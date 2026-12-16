"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import NextImage from "next/image";
import { ImagenAmpliable } from "@/components/VisorImagen";
import { Camera, Check, ChevronDown, FileText, Images, LogOut, Moon, RefreshCw, RotateCcw, ScanLine, SlidersHorizontal, Sun, X } from "lucide-react";
import { getSession } from "@/lib/auth";
import { SalidaDeKiosko } from "@/components/SalidaDeKiosko";
import { compressImage } from "@/lib/image-compress";
import { DocScanner } from "@/components/DocScanner";
import type { User } from "@/lib/types";
import { AppFrame, AppHeader } from "@/components/ui";
import { puedeConAsistenciaAxo } from "@/lib/operational-checklist-reminders";
import estilos from "./checklist.module.css";
import { esAplicacionInstalada, scannerDocumentosNativo, urlArchivoNativo } from "@/lib/puente-nativo";
import { portadaDe } from "@/lib/portada";
import { EVENTO_ENTREGA, encolar } from "@/lib/cola-envio";
import { useCambioDeDia } from "@/lib/use-cambio-de-dia";
import { camposDeEscaneo, camposDeEvidencia, camposDeTarea } from "@/lib/cola-checklist";
import { leerJson } from "@/lib/respuesta-api";

type Section = "APERTURA" | "CIERRE";
type ScanPhoto = { id: string; url: string; fileName: string | null; createdAt: string };
type ChecklistItem = {
  key: string;
  label: string;
  section: Section;
  kind: "check" | "scan";
  completed: boolean;
  note: string | null;
  evidenceUrl: string | null;
  completedAt: string | null;
  completedBy: string | null;
  scans: ScanPhoto[];
};
type AxoAttendance = {
  enabled: true;
  date: string;
  dateLabel: string;
  dueTime: string;
  formUrl: string;
  status: "CONFIRMED" | "PENDING" | "OVERDUE";
  confirmedAt: string | null;
  confirmedBy: string | null;
  people: Array<{
    name: string;
    role: string;
    roleLabel: string;
    expectedAt: string;
    arrivedAt: string | null;
    attendanceCaptured: boolean;
  }>;
};

/** Un escaneo (varias fotos) se considera hecho cuando ya tiene al menos una. */
function isDone(item: ChecklistItem): boolean {
  return item.kind === "scan" ? item.scans.length > 0 : item.completed;
}

const SECTIONS: { id: Section; label: string; icon: typeof Sun }[] = [
  { id: "APERTURA", label: "Apertura", icon: Sun },
  { id: "CIERRE", label: "Cierre", icon: Moon }
];

export default function ChecklistPage() {
  const router = useRouter();
  const [session, setSession] = useState<User | null>(null);
  const [pidiendoSalida, setPidiendoSalida] = useState(false);
  const [items, setItems] = useState<ChecklistItem[]>([]);
  const [date, setDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [axoAttendance, setAxoAttendance] = useState<AxoAttendance | null>(null);
  const [axoConfirming, setAxoConfirming] = useState(false);
  const [axoError, setAxoError] = useState("");
  // Foto recién capturada, esperando que se ajusten las esquinas en el escáner.
  const [scanning, setScanning] = useState<{ item: ChecklistItem; file: File } | null>(null);

  useEffect(() => {
    getSession().then((current) => {
      if (!current) { router.replace("/login"); return; }
      // El usuario kiosko SÍ entra aquí aunque sea ASESOR (es su única pantalla).
      if (!current.checklistOnly && current.role === "ASESOR") { router.replace(portadaDe(current, esAplicacionInstalada())); return; }
      setSession(current);
    });
  }, [router]);

  useEffect(() => {
    if (!session) return;
    void load();
    // El kiosko tambien: es el telefono que esta a la mano al abrir la tienda,
    // que es justo cuando hay que pasar la lista al Forms. Lo decide
    // `puedeConAsistenciaAxo`, el mismo criterio que aplica el servidor.
    if (puedeConAsistenciaAxo(session)) void loadAxoAttendance();
  }, [session]);

  /*
   * Cuando la cola consigue mandar lo que estaba guardado, la pantalla tiene que
   * enterarse: sin esto, la evidencia ya subida no aparecería hasta recargar y
   * la persona la volvería a tomar.
   */
  useEffect(() => {
    if (!session) return;
    const alCambiar = () => { void silentRefresh(); };
    window.addEventListener(EVENTO_ENTREGA, alCambiar);
    return () => window.removeEventListener(EVENTO_ENTREGA, alCambiar);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  /*
   * ⚠️ A medianoche, o al abrir el teléfono a la mañana siguiente, se carga el
   * día nuevo. Sin esto la pantalla seguía con el de ayer hasta cerrar la app
   * del todo, y como `date` viaja con cada captura, marcar una tarea la
   * marcaba en el día ANTERIOR. Ver `lib/use-cambio-de-dia.ts`.
   */
  useCambioDeDia(date, () => {
    setItems([]);
    setDate("");
    setAviso("");
    setAxoAttendance(null);
    void load();
    if (session && puedeConAsistenciaAxo(session)) void loadAxoAttendance();
  });

  async function loadAxoAttendance() {
    try {
      const response = await fetch("/api/attendance-axo", { cache: "no-store" });
      const payload = await leerJson(response) as AxoAttendance | { enabled: false };
      if (response.ok && payload.enabled) setAxoAttendance(payload);
    } catch {
      // El checklist principal sigue funcionando aunque este apoyo no cargue.
    }
  }

  async function confirmAxoAttendance() {
    setAxoConfirming(true);
    setAxoError("");
    try {
      const response = await fetch("/api/attendance-axo", { method: "POST" });
      const payload = await leerJson(response) as AxoAttendance | { error?: string };
      if (!response.ok || !("enabled" in payload) || !payload.enabled) {
        throw new Error("error" in payload ? payload.error : "No se pudo registrar el envío.");
      }
      setAxoAttendance(payload);
    } catch (requestError) {
      setAxoError(requestError instanceof Error ? requestError.message : "No se pudo registrar el envío.");
    } finally {
      setAxoConfirming(false);
    }
  }

  async function load() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/checklist", { cache: "no-store" });
      const payload = await leerJson(response) as { date: string; items: ChecklistItem[]; error?: string };
      if (!response.ok) throw new Error(payload.error ?? "No se pudo cargar el checklist.");
      setItems(payload.items);
      setDate(payload.date);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "No se pudo cargar el checklist.");
    } finally {
      setLoading(false);
    }
  }

  /**
   * Refresco silencioso (sin spinner): para reflejar las páginas de vouchers que
   * se copian a la tarea de cierre del lado del servidor, y lo que la cola
   * consigue entregar después.
   *
   * ⚠️ **Las entregas seguidas se juntan en UN refresco.** El escáner nativo
   * admite 25 páginas: sin esta guarda, vaciar la cola pediría el checklist
   * entero 25 veces seguidas, justo cuando la señal acaba de volver y es mala.
   * Al terminar se vuelve a mirar una vez, para no perder lo que llegó mientras
   * tanto.
   */
  const refrescando = useRef(false);
  const refrescoPendiente = useRef(false);

  async function silentRefresh(): Promise<void> {
    if (refrescando.current) { refrescoPendiente.current = true; return; }
    refrescando.current = true;
    try {
      await pedirChecklist();
    } finally {
      refrescando.current = false;
      if (refrescoPendiente.current) {
        refrescoPendiente.current = false;
        void silentRefresh();
      }
    }
  }

  async function pedirChecklist() {
    try {
      const response = await fetch("/api/checklist", { cache: "no-store" });
      const payload = await leerJson(response) as { items: ChecklistItem[] };
      if (response.ok) setItems(payload.items);
    } catch {
      // silencioso a propósito
    }
  }

  /**
   * Manda la petición y distingue «el servidor dijo que no» de «no salió de
   * aquí».
   *
   * ⚠️ Es la misma lección de `getSession()`: confundirlos pierde la captura
   * cuando solo parpadeó la señal, o esconde un rechazo real como si fuera falta
   * de red. Solo lo segundo se encola.
   */
  async function mandar(ruta: string, init: RequestInit): Promise<Response | null> {
    try {
      return await fetch(ruta, init);
    } catch {
      return null;
    }
  }

  async function toggle(item: ChecklistItem) {
    setBusyKey(item.key);
    const previous = items;
    setItems((current) => current.map((i) => i.key === item.key ? { ...i, completed: !i.completed } : i));
    try {
      const response = await mandar("/api/checklist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemKey: item.key, completed: !item.completed, note: item.note ?? undefined })
      });

      if (response === null) {
        // Sin red: se guarda para mandarla al haber señal y la marca SE QUEDA.
        // Devolverla a su sitio haría creer que no se registró.
        const encolada = await encolar({
          ruta: "/api/checklist",
          etiqueta: item.label,
          campos: camposDeTarea(item, date, !item.completed)
        });
        if (!encolada) {
          setItems(previous);
          setError("Sin conexión y sin sitio para guardarla. Inténtalo otra vez.");
        }
        return;
      }

      const payload = await leerJson(response) as { items: ChecklistItem[] };
      if (!response.ok) throw new Error();
      setItems(payload.items);
    } catch {
      setItems(previous);
    } finally {
      setBusyKey(null);
    }
  }

  async function attachPhoto(item: ChecklistItem, file: File) {
    setBusyKey(item.key);
    setError("");
    try {
      // En kiosko (celular de la tienda, gama baja) la evidencia se comprime más:
      // sube más rápido y no necesita alta resolución (es prueba de la tarea).
      const image = session?.checklistOnly
        ? await compressImage(file, 1500, 0.78)
        : await compressImage(file);
      const form = new FormData();
      form.append("itemKey", item.key);
      form.append("completed", String(item.completed));
      if (item.note) form.append("note", item.note);
      form.append("image", image, "evidencia.jpg");
      const response = await mandar("/api/checklist", { method: "POST", body: form });

      if (response === null) {
        const encolada = await encolar({
          ruta: "/api/checklist",
          etiqueta: `Evidencia de ${item.label}`,
          campos: camposDeEvidencia(item, date, item.completed, image),
          nombreArchivo: "evidencia.jpg"
        });
        setAviso(encolada
          ? "Sin conexión: la foto quedó guardada y se envía sola al volver la señal."
          : "");
        if (!encolada) setError("Sin conexión y sin sitio para guardar la foto. Inténtalo otra vez.");
        return;
      }

      const payload = await leerJson(response) as { items: ChecklistItem[]; error?: string };
      if (!response.ok) throw new Error(payload.error ?? "No se pudo subir la evidencia.");
      setItems(payload.items);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "No se pudo subir la evidencia.");
    } finally {
      setBusyKey(null);
    }
  }

  async function addScan(item: ChecklistItem, image: Blob) {
    setBusyKey(item.key);
    setError("");
    try {
      // La imagen ya viene enderezada y con el fondo blanco desde el escáner.
      const form = new FormData();
      form.append("itemKey", item.key);
      if (date) form.append("date", date);
      form.append("image", image, "escaneo.jpg");
      const response = await mandar("/api/checklist/scan", { method: "POST", body: form });

      if (response === null) {
        /*
         * Sin red la página queda encolada, pero NO se pinta una miniatura: no
         * hay todavía ni id ni foto servida, y dibujar una falsa haría creer que
         * ya subió. El aviso y la franja de arriba dicen lo que hay.
         */
        const encolada = await encolar({
          ruta: "/api/checklist/scan",
          etiqueta: `Página de ${item.label}`,
          campos: camposDeEscaneo(item, date, image),
          nombreArchivo: "escaneo.jpg"
        });
        setAviso(encolada
          ? "Sin conexión: la página quedó guardada y se envía sola al volver la señal."
          : "");
        if (!encolada) setError("Sin conexión y sin sitio para guardar la página. Inténtalo otra vez.");
        return;
      }

      const payload = await leerJson(response) as { scan?: ScanPhoto; error?: string };
      if (!response.ok || !payload.scan) throw new Error(payload.error ?? "No se pudo subir la foto.");
      const added = payload.scan;
      setItems((current) => current.map((i) => i.key === item.key ? { ...i, scans: [...i.scans, added] } : i));
      // Los vouchers se copian a la tarea de cierre en el servidor → refrescar
      // para que esas páginas aparezcan también allá.
      if (item.label.toLowerCase().includes("voucher")) void silentRefresh();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "No se pudo subir la foto.");
    } finally {
      setBusyKey(null);
    }
  }

  async function addNativeScans(item: ChecklistItem) {
    const scanner = scannerDocumentosNativo();
    if (!scanner) return;
    setBusyKey(item.key);
    setError("");
    try {
      const result = await scanner.escanear({ limite: 25, galeria: true });
      if (result.cancelado || result.paginas.length === 0) return;
      const blobs: Blob[] = [];
      for (const path of result.paginas) {
        const url = urlArchivoNativo(path);
        if (!url) throw new Error("La APK no pudo abrir una página escaneada.");
        const response = await fetch(url);
        if (!response.ok) throw new Error("La APK no pudo leer una página escaneada.");
        blobs.push(await response.blob());
      }
      /*
       * ⚠️ **En cuanto UNA página se encola, van a la cola TODAS las siguientes.**
       *
       * Estas páginas se juntan en un PDF y el orden es el del envío. Si la 3 se
       * encola por un corte de señal y la 4 se manda directa porque la señal
       * volvió, el PDF sale con la 4 antes que la 3 — y eso no se ve hasta abrir
       * el documento ya entregado.
       */
      let sinRed = false;
      let encoladas = 0;
      for (let index = 0; index < blobs.length; index++) {
        const pagina = blobs[index];
        if (!pagina) continue;
        const nombre = `escaneo-${index + 1}.jpg`;

        if (!sinRed) {
          const form = new FormData();
          form.append("itemKey", item.key);
          if (date) form.append("date", date);
          form.append("image", pagina, nombre);
          const response = await mandar("/api/checklist/scan", { method: "POST", body: form });
          if (response !== null) {
            const payload = await leerJson(response) as { scan?: ScanPhoto; error?: string };
            if (!response.ok || !payload.scan) throw new Error(payload.error ?? `No se pudo subir la página ${index + 1}.`);
            const added = payload.scan;
            setItems((current) => current.map((entry) => entry.key === item.key
              ? { ...entry, scans: [...entry.scans, added] }
              : entry));
            continue;
          }
          sinRed = true;
        }

        const encolada = await encolar({
          ruta: "/api/checklist/scan",
          etiqueta: `Página ${index + 1} de ${item.label}`,
          campos: camposDeEscaneo(item, date, pagina),
          nombreArchivo: nombre
        });
        if (!encolada) {
          setError(`Sin conexión y sin sitio para guardar la página ${index + 1}. Vuelve a escanearla.`);
          break;
        }
        encoladas += 1;
      }

      if (encoladas > 0) {
        setAviso(`Sin conexión: ${encoladas} página(s) quedaron guardadas y se envían solas al volver la señal.`);
      }
      if (item.label.toLowerCase().includes("voucher")) void silentRefresh();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "No se pudo usar el escáner nativo.");
    } finally {
      setBusyKey(null);
    }
  }

  async function removeScan(item: ChecklistItem, scanId: string) {
    setError("");
    const previous = items;
    setItems((current) => current.map((i) => i.key === item.key ? { ...i, scans: i.scans.filter((s) => s.id !== scanId) } : i));
    try {
      const response = await fetch(`/api/checklist/scan?id=${scanId}`, { method: "DELETE" });
      if (!response.ok) throw new Error();
    } catch {
      setItems(previous);
      setError("No se pudo borrar la foto.");
    }
  }

  async function generatePdf(item: ChecklistItem): Promise<{ pdfUrl: string; sentToTelegram: boolean }> {
    const response = await fetch("/api/checklist/scan/pdf", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ itemKey: item.key, date: date || undefined })
    });
    const payload = await leerJson(response) as { pdfUrl?: string; sentToTelegram?: boolean; error?: string };
    if (!response.ok || !payload.pdfUrl) throw new Error(payload.error ?? "No se pudo generar el PDF.");
    return { pdfUrl: payload.pdfUrl, sentToTelegram: payload.sentToTelegram ?? false };
  }

  const dateLabel = date
    ? new Date(`${date}T00:00:00Z`).toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })
    : "";

  // Usuario kiosko (celular de la tienda): sin navegación ni "atrás", solo salir.
  const kiosk = session?.checklistOnly === true;
  return (
    <>
      <SalidaDeKiosko abierto={pidiendoSalida} onCancelar={() => setPidiendoSalida(false)} />
      <AppHeader
        title="Checklist"
        subtitle={dateLabel ? dateLabel.charAt(0).toUpperCase() + dateLabel.slice(1) : "Apertura y cierre"}
        backHref={kiosk ? undefined : "/manager"}
        action={kiosk ? (
          /* ⚠️ Ya no cierra directo: el kiosko lo cierra gerencia con su PIN.
             Es el aparato compartido de la tienda, y cerrarlo aquí dejaba a
             cualquiera entrando con su cuenta personal y el kiosko fuera de
             servicio. El candado de verdad está en el servidor; esto solo pide
             lo que el servidor va a exigir. */
          <button type="button" onClick={() => setPidiendoSalida(true)} className={estilos.cabecera}>
            <LogOut size={14} />Salir
          </button>
        ) : (
          <button type="button" aria-label="Editar checklist" onClick={() => router.push("/checklist/config")} className={estilos.cabecera}>
            <SlidersHorizontal size={18} />
          </button>
        )}
      />
      <AppFrame>
        <div className={estilos.siete}>
          {error ? <p role="alert" className="mb-3 rounded-2xl bg-(--mal-suave) px-4 py-3 text-sm font-semibold text-(--mal)">{error}</p> : null}
          {aviso ? <p role="status" className="mb-3 rounded-2xl bg-(--activa) px-4 py-3 text-sm font-semibold text-(--enlace)">{aviso}</p> : null}
          {loading ? (
            <div aria-label="Cargando checklist" role="status" className="space-y-5 px-1 pt-2">
              {[0, 1, 2, 3, 4].map((i) => (
                <div key={i} className="flex animate-pulse items-center gap-4 motion-reduce:animate-none"><span className="size-6.5 rounded-full bg-line" /><span className="h-4 w-2/3 rounded-full bg-line" /></div>
              ))}
            </div>
          ) : (
            <LineaDelDia
              items={items}
              fallo={Boolean(error)}
              busyKey={busyKey}
              onToggle={(item) => void toggle(item)}
              onPhoto={(item, file) => void attachPhoto(item, file)}
              onCapture={(item, file) => setScanning({ item, file })}
              onNativeScan={(item) => void addNativeScans(item)}
              onRemove={(item, scanId) => void removeScan(item, scanId)}
              onGeneratePdf={(item) => generatePdf(item)}
            >
              {axoAttendance ? (
                <AxoAttendanceCard
                  report={axoAttendance}
                  confirming={axoConfirming}
                  error={axoError}
                  onConfirm={() => void confirmAxoAttendance()}
                />
              ) : null}
            </LineaDelDia>
          )}
        </div>
      </AppFrame>
      {scanning ? (
        <DocScanner
          file={scanning.file}
          lite={kiosk}
          onDone={(blob) => { const { item } = scanning; setScanning(null); void addScan(item, blob); }}
          onCancel={() => setScanning(null)}
        />
      ) : null}
    </>
  );
}

type Acciones = {
  onToggle: (item: ChecklistItem) => void;
  onPhoto: (item: ChecklistItem, file: File) => void;
  onCapture: (item: ChecklistItem, file: File) => void;
  onNativeScan: (item: ChecklistItem) => void;
  onRemove: (item: ChecklistItem, scanId: string) => void;
  onGeneratePdf: (item: ChecklistItem) => Promise<{ pdfUrl: string; sentToTelegram: boolean }>;
};

/** El mismo checklist en la APK, la PWA y el celular de la tienda. */
function LineaDelDia({ items, fallo, busyKey, children, ...acciones }: Acciones & {
  items: ChecklistItem[];
  /** No se pudo cargar: sin puntos no significa que no los haya. */
  fallo: boolean;
  busyKey: string | null;
  children?: React.ReactNode;
}) {
  // El punto abierto es el que se toque; si no, el siguiente pendiente del día.
  const [elegido, setElegido] = useState<string | null>(null);
  const abierto = elegido ?? SECTIONS.flatMap((section) => items.filter((item) => item.section === section.id)).find((item) => !isDone(item))?.key;
  const nativeScannerAvailable = Boolean(scannerDocumentosNativo());

  return (
    <>
      {children}
      {items.length === 0 && !fallo ? (
        <section className={`${estilos.dia} text-center`}>
          <h2 className="pt-8 text-base font-semibold text-ink">Sin puntos configurados</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-muted">Gerencia puede agregar puntos desde Editar.</p>
        </section>
      ) : null}
      {SECTIONS.map((section) => {
        const puntos = items.filter((item) => item.section === section.id);
        if (puntos.length === 0) return null;
        const hechos = puntos.filter(isDone).length;
        const SectionIcon = section.icon;
        return (
          <section key={section.id} aria-labelledby={`seccion-${section.id}`} className={section.id === "CIERRE" ? estilos.noche : estilos.dia} data-native-checklist>
            <h2 id={`seccion-${section.id}`} className={estilos.titulo}>
              <SectionIcon size={22} aria-hidden />{section.label}
              <span>{hechos === puntos.length ? "Completo" : `${hechos} de ${puntos.length}`}</span>
            </h2>
            <div>
              {puntos.map((item) => {
                const comun = {
                  item,
                  busy: busyKey === item.key,
                  abierto: abierto === item.key,
                  onAbrir: () => setElegido((actual) => actual === item.key ? null : item.key)
                };
                return item.kind === "scan" ? (
                  <PuntoDeEscaneo
                    key={item.key}
                    {...comun}
                    // Se queda abierto al escanear: falta revisar las hojas y enviar el PDF.
                    onNativeScan={nativeScannerAvailable ? () => { setElegido(item.key); acciones.onNativeScan(item); } : undefined}
                    onCapture={(file) => { setElegido(item.key); acciones.onCapture(item, file); }}
                    onRemove={(scanId) => acciones.onRemove(item, scanId)}
                    onGeneratePdf={() => acciones.onGeneratePdf(item)}
                  />
                ) : (
                  <PuntoDeTarea
                    key={item.key}
                    {...comun}
                    onToggle={() => { setElegido(null); acciones.onToggle(item); }}
                    onPhoto={(file) => { setElegido(item.key); acciones.onPhoto(item, file); }}
                  />
                );
              })}
            </div>
          </section>
        );
      })}
    </>
  );
}

function AxoAttendanceCard({ report, confirming, error, onConfirm }: {
  report: AxoAttendance;
  confirming: boolean;
  error: string;
  onConfirm: () => void;
}) {
  const [abierta, setAbierta] = useState(false);
  const confirmed = report.status === "CONFIRMED";
  if (confirmed) {
    return (
      <section className={estilos.axo} data-estado={report.status}>
        <div className={estilos.axoCabeza}>
          <Check size={19} className="shrink-0" />
          <p className={estilos.axoTitulo}><span>Asistencia AXO enviada<small>Confirmó {report.confirmedBy ?? "gerencia"} a las {hora(report.confirmedAt!)}</small></span></p>
        </div>
      </section>
    );
  }
  return (
    <section className={estilos.axo} data-estado={report.status}>
      <div className={estilos.axoCabeza}>
        <button type="button" onClick={() => setAbierta((valor) => !valor)} aria-expanded={abierta} className={estilos.axoTitulo}>
          <span>Asistencia AXO<small>{report.status === "OVERDUE" ? "Fuera de horario" : `Antes de ${report.dueTime}`}</small></span>
          <ChevronDown size={18} className={`transition-transform ${abierta ? "rotate-180" : ""}`} />
        </button>
        {/* Al abrir el formulario queda a la vista «Registrar como enviado» para la vuelta. */}
        <a href={report.formUrl} target="_blank" rel="noopener noreferrer" onClick={() => setAbierta(true)} className={estilos.axoEnlace}>Abrir Forms</a>
      </div>
      {abierta ? (
        <div className="pb-3 pr-3">
          <p className="text-[13px] leading-5">Ten listas las imágenes del POS y la foto grupal. Envía el formulario oficial y después registra la confirmación aquí.</p>
          {report.people.length ? (
            <ul className="my-2 max-h-52 overflow-y-auto">
              {report.people.map((person) => (
                <li key={`${person.role}-${person.name}`} className="flex items-center justify-between gap-3 py-1.5 text-sm">
                  <span className="min-w-0"><b className="block truncate font-semibold">{person.name}</b><span className="text-xs">{person.roleLabel}, entrada programada {person.expectedAt}</span></span>
                  <b className="shrink-0 font-semibold">{person.arrivedAt ?? "Sin captura"}</b>
                </li>
              ))}
            </ul>
          ) : null}
          <button type="button" onClick={onConfirm} disabled={confirming} className={`${estilos.primario} mt-2 w-full`}>
            <Check size={18} /> {confirming ? "Registrando…" : "Registrar como enviado"}
          </button>
          <p className="mt-2 text-xs leading-4">Microsoft conserva la respuesta oficial. Clarvex registra la confirmación de gerencia.</p>
        </div>
      ) : null}
      {error ? <p role="alert" className="pb-3 pr-3 text-sm font-semibold text-(--mal)">{error}</p> : null}
    </section>
  );
}

function hora(fecha: string): string {
  return new Date(fecha).toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" });
}

type Punto = { item: ChecklistItem; busy: boolean; abierto: boolean; onAbrir: () => void };

/** El círculo completa el punto; el nombre lo abre para agregar evidencia o deshacerlo. */
function PuntoDeTarea({ item, busy, abierto, onAbrir, onToggle, onPhoto }: Punto & {
  onToggle: () => void;
  onPhoto: (file: File) => void;
}) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const opcionesRef = useRef<HTMLDetailsElement>(null);
  const elegir = (input: HTMLInputElement | null) => {
    if (opcionesRef.current) opcionesRef.current.open = false;
    input?.click();
  };
  const hecho = item.completed;
  return (
    <article className={estilos.punto} data-hecho={hecho || undefined} data-abierto={abierto || undefined}>
      <button
        type="button"
        // Un punto hecho no se deshace con un toque suelto: se abre y se confirma.
        onClick={hecho ? onAbrir : onToggle}
        disabled={busy}
        aria-label={`${hecho ? "Ver" : "Completar"}: ${item.label}`}
        className={estilos.nodo}
      >
        <span>{busy ? <RefreshCw size={14} className="animate-spin" /> : hecho ? <Check size={15} strokeWidth={3} /> : null}</span>
      </button>
      <div className={estilos.cuerpo}>
        <button type="button" onClick={onAbrir} aria-expanded={abierto} className={estilos.cabeza}>
          <span>{item.label}</span>
          {item.completedAt ? <small>{hora(item.completedAt)}</small> : item.evidenceUrl && !abierto ? <small>Con foto</small> : null}
        </button>
        {abierto ? (
          <>
            {hecho && item.completedBy ? <p className={estilos.nota}>Lo completó {item.completedBy}</p> : null}
            {item.evidenceUrl ? (
              <ImagenAmpliable src={item.evidenceUrl} alt="Evidencia" className="mt-1 block">
                <NextImage src={item.evidenceUrl} alt="Evidencia" width={72} height={72} className="size-18 rounded-2xl object-cover" unoptimized />
              </ImagenAmpliable>
            ) : null}
            <div className={estilos.acciones}>
              <button type="button" onClick={onToggle} disabled={busy} className={hecho ? estilos.secundario : estilos.primario}>
                {busy ? <RefreshCw size={18} className="animate-spin" /> : hecho ? <RotateCcw size={17} /> : <Check size={19} strokeWidth={2.6} />}
                {busy ? "Guardando…" : hecho ? "Marcar pendiente" : "Completar"}
              </button>
              <details ref={opcionesRef} className="relative">
                <summary className={estilos.cuadro} aria-label={`Agregar evidencia: ${item.label}`}><Camera size={20} /></summary>
                <div className={estilos.menu}>
                  <button type="button" onClick={() => elegir(cameraRef.current)} disabled={busy} className={estilos.opcion}><Camera size={17} /> Tomar evidencia</button>
                  <button type="button" onClick={() => elegir(galleryRef.current)} disabled={busy} className={estilos.opcion}><Images size={17} /> Elegir de galería</button>
                </div>
              </details>
            </div>
          </>
        ) : null}
      </div>
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) onPhoto(file); event.target.value = ""; }} />
      <input ref={galleryRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) onPhoto(file); event.target.value = ""; }} />
    </article>
  );
}

/**
 * Ítem de ESCANEO: varias páginas por documento (corte de caja, vouchers,
 * depósito). Se escanean las hojas y luego se juntan en UN PDF que se manda al
 * canal de Telegram. `capture="environment"` abre la cámara trasera directo.
 */
function PuntoDeEscaneo({ item, busy, abierto, onAbrir, onNativeScan, onCapture, onRemove, onGeneratePdf }: Punto & {
  onNativeScan?: () => void;
  onCapture: (file: File) => void;
  onRemove: (scanId: string) => void;
  onGeneratePdf: () => Promise<{ pdfUrl: string; sentToTelegram: boolean }>;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdf, setPdf] = useState<{ url: string; sent: boolean } | null>(null);
  const [pdfError, setPdfError] = useState("");
  const pages = item.scans.length;
  const done = pages > 0;

  // Si cambian las páginas después de generar, el PDF queda desactualizado.
  const pagesKey = item.scans.map((s) => s.id).join(",");
  useEffect(() => { setPdf(null); }, [pagesKey]);

  async function makePdf() {
    setPdfBusy(true);
    setPdfError("");
    try {
      const result = await onGeneratePdf();
      setPdf({ url: result.pdfUrl, sent: result.sentToTelegram });
    } catch (error) {
      setPdfError(error instanceof Error ? error.message : "No se pudo generar el PDF.");
    } finally {
      setPdfBusy(false);
    }
  }

  const estado = busy ? "Subiendo páginas…" : pages ? `${pages} ${pages === 1 ? "página" : "páginas"}` : "";
  const textoPdf = pdfBusy ? "Generando PDF…" : pdf ? "Regenerar PDF" : "Enviar PDF";
  return (
    <article className={estilos.punto} data-hecho={done || undefined} data-abierto={abierto || undefined}>
      <button type="button" onClick={onAbrir} aria-label={`Ver: ${item.label}`} className={estilos.nodo}>
        <span>{busy ? <RefreshCw size={14} className="animate-spin" /> : done ? <Check size={15} strokeWidth={3} /> : null}</span>
      </button>
      <div className={estilos.cuerpo}>
        <div className="flex gap-2">
          <button type="button" onClick={onAbrir} aria-expanded={abierto} className={estilos.cabeza}>
            <span>{item.label}</span>
            {estado ? <small>{estado}</small> : null}
          </button>
          {/* ⚠️ También con el punto cerrado: escaneado no significa enviado. */}
          {done && !abierto && !pdf ? (
            <button type="button" onClick={() => void makePdf()} disabled={pdfBusy} className={`${estilos.secundario} ${estilos.corto}`}>{textoPdf}</button>
          ) : null}
        </div>
        {abierto ? (
          <>
            {pages ? (
              <div className="flex gap-3 overflow-x-auto pb-1 pt-2">
                {item.scans.map((scan, index) => (
                  <div key={scan.id} className="relative shrink-0 pr-2">
                    <ImagenAmpliable src={scan.url} alt={`Página ${index + 1}`}>
                      <NextImage src={scan.url} alt={`Página ${index + 1}`} width={64} height={64} className="size-16 rounded-xl object-cover" unoptimized />
                    </ImagenAmpliable>
                    <span className="absolute bottom-1 left-1 rounded-md bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-white">{index + 1}</span>
                    <button type="button" onClick={() => onRemove(scan.id)} aria-label={`Borrar página ${index + 1}`} className="absolute -top-2 right-0 grid size-7 place-items-center rounded-full bg-[#b81240] text-white">
                      <X size={13} />
                    </button>
                  </div>
                ))}
              </div>
            ) : <p className={estilos.nota}>Captura todas las hojas en una sola sesión.</p>}
            <div className={estilos.acciones}>
              <button type="button" onClick={() => onNativeScan ? onNativeScan() : fileRef.current?.click()} disabled={busy} className={pages ? estilos.secundario : estilos.primario}>
                {busy ? <RefreshCw size={18} className="animate-spin" /> : onNativeScan ? <ScanLine size={18} /> : <Camera size={18} />}
                {busy ? "Subiendo…" : pages ? "Más páginas" : "Escanear"}
              </button>
              {pages ? <button type="button" onClick={() => void makePdf()} disabled={pdfBusy} className={estilos.primario}><FileText size={18} />{textoPdf}</button> : null}
            </div>
          </>
        ) : null}
        {pdf ? (
          <a href={pdf.url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-sm font-semibold text-(--ok)">
            PDF listo{pdf.sent ? ", enviado a Telegram" : ""}
          </a>
        ) : null}
        {pdfError ? <p role="alert" className="py-2 text-sm font-semibold text-(--mal)">{pdfError}</p> : null}
      </div>
      <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) onCapture(file); event.target.value = ""; }} />
    </article>
  );
}

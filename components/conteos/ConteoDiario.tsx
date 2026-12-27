"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, CheckCircle2, Copy, HelpCircle, ScanLine, X } from "lucide-react";
import { getSession } from "@/lib/auth";
import type { User } from "@/lib/types";
import {
  checkRow,
  DROP_REASONS,
  REASON_LABEL,
  REASON_REF_LABEL,
  copyLines,
  nextSlot,
  rowMovement,
  type DailyRow,
  type DailySummary,
  type DropReason
} from "@/lib/daily-count";
import { dashboardDateKey } from "@/lib/dashboard-kpi";
import { conteoDiario, diarioConPendientes, diarioDeHoy, ESPERA_CAPTURA_MS, guardarSinSenal, intencionDe, useConteoPendiente } from "@/lib/conteo-pendiente";
import { useKeyboardInset } from "@/lib/use-keyboard-inset";
import { useCargaConReintento } from "@/lib/use-carga";
import { useCambioDeDia } from "@/lib/use-cambio-de-dia";
import { NoSePudoCargar } from "@/components/conteos/NoSePudoCargar";
import { Badge, Card } from "@/components/ui";
import { ScannerOverlay } from "@/components/conteos/ScannerOverlay";
import { useTono } from "@/components/conteos/tono";

/**
 * Conteo diario de una sección del piso (hoy, dama).
 *
 * No es el conteo físico: no lleva teórico, no cierra ronda y no toca el
 * kardex. Compara contra el conteo anterior de la misma sección y pide motivo
 * solo a los marbetes que BAJARON.
 */

type State = {
  section: string;
  date: string;
  countId: string | null;
  status: string | null;
  previousDate: string | null;
  rows: DailyRow[];
  summary: DailySummary;
};

/** Quién está contando ahora mismo, y en qué marbete. Sin cantidades: ciego. */
type Presente = { userId: string; userName: string; tagNumber: number | null };

/** Hoy en la hora de la tienda: en UTC, después de las 18:00 ya sería mañana. */
const today = () => dashboardDateKey();

export function ConteoDiarioView({ section = "DAMA", desktop = false }: { section?: string; desktop?: boolean }) {
  const tono = useTono();
  const [user, setUser] = useState<User | null>(null);
  const [delServidor, setState] = useState<State | null>(null);
  /** No se pudo abrir el conteo de hoy por falta de red: se cuenta igual y se abre al entregar. */
  const [sinRed, setSinRed] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [editing, setEditing] = useState<DailyRow | null>(null);
  const [present, setPresent] = useState<Presente[]>([]);
  /** La última huella conocida del día; si cambia, es que alguien contó. */
  const huellaVista = useRef<string | null>(null);
  /** Cambió algo mientras había un marbete abierto: se recarga al cerrarlo. */
  const pendienteDeRecargar = useRef(false);

  /** Quién está en cada marbete, para pintarlo en su tarjeta. */
  const contandoPorMarbete = useMemo(() => {
    const mapa = new Map<number, string>();
    for (const p of present) if (p.tagNumber !== null) mapa.set(p.tagNumber, p.userName);
    return mapa;
  }, [present]);

  const manager = user?.role === "GERENTE" || user?.role === "SUBGERENTE";

  /*
   * ⚠️ El `if (response.ok)` de antes DESCARTABA en silencio un 500, un 403 o
   * un 401: el estado seguía en `null` y la pantalla quedaba igual que sin red.
   * Desde fuera, «el servidor falló» y «no hay señal» se veían idénticos, y
   * piden cosas distintas de quien lo vive. Ahora el fallo sale y se enseña.
   */
  const load = useCallback(async () => {
    const response = await fetch(`/api/conteos/diario?section=${encodeURIComponent(section)}`, {
      cache: "no-store"
    });
    if (!response.ok) throw new Error(`/api/conteos/diario respondió ${response.status}`);
    const estado = diarioDeHoy(await response.json() as State, today());
    setState(estado);
    if (estado.countId !== null) setSinRed(false);
  }, [section]);

  // Lo contado sin señal se ve igual que lo demás mientras llega.
  const pendientes = useConteoPendiente(conteoDiario(section, delServidor?.date ?? today()), load);
  const state = useMemo(() => delServidor && diarioConPendientes(delServidor, pendientes), [delServidor, pendientes]);

  const { fallo, cargando, reintentar } = useCargaConReintento(load);

  /* ⚠️ La carga inicial la hace ahora `useCargaConReintento`, arriba. Dejarla
     aquí también pediría los datos DOS veces en cada montaje. */
  useEffect(() => {
    getSession().then(setUser);
  }, []);

  /**
   * Cierra el marbete y recarga si algo cambió mientras estaba abierto.
   *
   * Va aquí y no en cada sitio que cierra el editor: si un camino se olvida de
   * llamarlo, la pantalla se queda con datos viejos y parece que el conteo en
   * vivo no funciona.
   */
  const cerrarEditor = useCallback(() => {
    setEditing(null);
    if (pendienteDeRecargar.current) {
      pendienteDeRecargar.current = false;
      void load();
    }
  }, [load]);

  /*
   * El pulso: quién está contando y si algo cambió.
   *
   * ⚠️ **Mientras hay un marbete abierto NO se recarga la lista.** El latido
   * sigue —para que los demás vean en cuál está— pero el estado se queda
   * quieto: volver a pintar bajo los dedos de alguien que está tecleando una
   * cantidad es la forma de perder una captura sin que nadie se entere. Si algo
   * cambió mientras tanto queda anotado y se recarga al cerrar.
   */
  useEffect(() => {
    if (!user) return;
    let vivo = true;
    const cuerpo = () =>
      JSON.stringify({ section, date: today(), tagNumber: editing?.number ?? null });

    const pulso = async () => {
      try {
        const response = await fetch("/api/conteos/diario/vivo", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: cuerpo(),
          cache: "no-store"
        });
        if (!response.ok || !vivo) return;
        const datos = (await response.json()) as { present: Presente[]; huella: string };
        if (!vivo) return;

        setPresent(datos.present ?? []);

        if (huellaVista.current === null) {
          huellaVista.current = datos.huella;
          return;
        }
        if (datos.huella === huellaVista.current) return;

        huellaVista.current = datos.huella;
        if (editing) pendienteDeRecargar.current = true;
        else void load();
      } catch {
        // Un corte de red no tiene que romper la pantalla: al siguiente pulso
        // se recupera solo. Es lo mismo que hace el chat.
      }
    };

    void pulso();
    const reloj = setInterval(pulso, 3_000);
    return () => {
      vivo = false;
      clearInterval(reloj);
    };
  }, [user, section, editing, load]);

  // Al salir de la pantalla se avisa, para no dejar un fantasma doce segundos.
  useEffect(() => {
    if (!user) return;
    return () => {
      void fetch("/api/conteos/diario/vivo", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ section, date: today() }),
        keepalive: true
      }).catch(() => {});
    };
  }, [user, section]);

  /*
   * ⚠️ Las cuatro escrituras pasan por aquí. Antes cada una hacía su `fetch` sin
   * `try`: sin señal --lo normal en el centro comercial-- el `fetch` reventaba,
   * `setBusy(false)` no llegaba a correr y TODOS los botones se quedaban
   * desactivados para siempre, sin un solo mensaje. La persona no sabía si lo
   * que capturó se había guardado. Ahora lo que no se guardó SIEMPRE se dice.
   */
  async function escribir(method: "POST" | "PATCH" | "PUT" | "DELETE", body: object, fallo: string, sinSenal?: () => Promise<void>): Promise<boolean> {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/conteos/diario", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        ...(sinSenal ? { signal: AbortSignal.timeout(ESPERA_CAPTURA_MS) } : {})
      });
      if (sinSenal && response.status >= 500) { await sinSenal(); return true; }
      const datos = (await response.json().catch(() => ({}))) as State & { error?: string };
      if (!response.ok) {
        setError(datos.error ?? (response.status >= 500 ? `${fallo} El servidor no respondió bien; inténtalo en un minuto.` : fallo));
        return false;
      }
      if (method !== "POST") setState(datos);
      return true;
    } catch {
      if (sinSenal) { await sinSenal(); return true; }
      if (method === "POST") { setSinRed(true); return false; }
      setError(`Sin conexión: ${fallo.charAt(0).toLowerCase()}${fallo.slice(1)} Vuelve a intentarlo cuando haya señal.`);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function openToday() {
    if (!navigator.onLine) { setSinRed(true); return; }
    if (await escribir("POST", { section, date: today() }, "No se pudo abrir el conteo.")) {
      setSinRed(false);
      try { await load(); } catch { setError("El conteo se abrió, pero no se pudo cargar. Desliza para reintentar."); }
    }
  }

  /** Guarda piezas y/o motivo de un marbete. El servidor devuelve el estado ya recalculado. */
  async function save(number: number, patch: { pieces?: number; slot?: 1 | 2 | 3; reason?: string | null; reasonRef?: string | null }) {
    if (!state) return;
    const sinSenal = async () => {
      if (!user) { setError("No se guardó el marbete. Vuelve a intentarlo."); return; }
      const slot = patch.slot ?? 1;
      const fila = state.rows.find((row) => row.number === number);
      const guardado = await guardarSinSenal({
        conteo: conteoDiario(section, state.date), numero: number, slot, piezas: patch.pieces,
        reason: patch.reason as DropReason | null | undefined, reasonRef: patch.reasonRef, userId: user.id,
        intencion: intencionDe(slot, (fila?.[`count${slot}`] ?? null) !== null, false, pendientes.filter((nota) => nota.numero === number))
      }, { section, date: state.date });
      if (!guardado) setError("No se guardó: el teléfono no tiene espacio. Anota las piezas.");
    };
    // Con algo por enviar, lo nuevo se forma detrás: así una corrección no llega antes que lo que corrige.
    if (!state.countId || pendientes.length > 0 || !navigator.onLine) return sinSenal();
    await escribir("PATCH", { countId: state.countId, number, ...patch }, "No se guardó el marbete.", sinSenal);
  }

  /** Corrige el número de etiqueta de una posición: se anotó mal. */
  async function renumber(number: number, newNumber: number) {
    if (!state?.countId) return;
    await escribir("PUT", { countId: state.countId, number, newNumber }, "No se pudo cambiar el marbete.");
  }

  /** Saca un marbete de la sección: se escaneó uno que no era. */
  async function remove(number: number) {
    if (!state?.countId) return;
    await escribir("DELETE", { countId: state.countId, number }, "No se pudo quitar el marbete.");
  }

  /*
   * ⚠️ El conteo del día se ABRE SOLO al entrar. Antes había que pulsar «Abrir»
   * y solo gerencia podía; si no estaba, nadie contaba. Se intenta una vez por
   * día: si falla, queda el botón y el mensaje, sin insistir en bucle.
   */
  const autoAbierto = useRef<string | null>(null);
  useEffect(() => {
    if (!state || state.countId !== null || state.date !== today()) return;
    if (autoAbierto.current === state.date) return;
    autoAbierto.current = state.date;
    void openToday();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.countId, state?.date]);

  /* A medianoche, o al volver a la app al día siguiente, se carga el día nuevo. */
  useCambioDeDia(state?.date, () => {
    setEditing(null);
    setState(null);
    void reintentar();
  });


  function handleScan(number: number) {
    setScanning(false);
    const known = state?.rows.find((row) => row.number === number);
    if (known) {
      setEditing(known);
      return;
    }
    // Marbete que aún no es de la sección: se enrola al guardarlo. Se abre la
    // hoja con la fila en blanco para que solo teclee las piezas.
    setEditing({
      number,
      position: 0,
      label: null,
      previous: null,
      current: null,
      count1: null,
      count2: null,
      count3: null,
      needsRecount: false,
      reason: null,
      reasonRef: null
    });
  }

  if (fallo) return <NoSePudoCargar cargando={cargando} onReintentar={() => void reintentar()} que="el conteo" />;
  if (!state) return <p className="px-1 py-6 text-sm text-muted">Cargando…</p>;

  const open = state.countId !== null ? state.status === "OPEN" : (sinRed || pendientes.length > 0) && state.date === today();
  const first = state.rows.length === 0;

  return (
    <div className={desktop ? "mx-auto max-w-2xl space-y-4" : "space-y-4"}>
      {error ? (
        <Card className={`p-3 text-sm font-semibold ${tono("border-orchid/30 bg-orchid/10 text-orchid", "border-rose-200 bg-rose-50 text-rose-700")}`}>{error}</Card>
      ) : null}

      <Card className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-muted">Sección {state.section}</p>
            <p className="text-lg font-black text-ink">{state.date}</p>
            <p className="mt-1 text-xs text-muted">
              {state.previousDate
                ? `Se compara contra el conteo del ${state.previousDate}.`
                : "Es el primer conteo: no hay contra qué comparar todavía."}
            </p>
          </div>
          {open ? <Badge tone="success">Abierto</Badge> : null}
        </div>

        {/* Quién más está en el conteo. Incluye a quien todavía no ha entrado a
            ningún marbete: saber que alguien acaba de abrir la pantalla ya
            cambia si sales tú a contar o no. */}
        {present.length > 0 ? (
          <p className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-sky-700">
            <span className="inline-block size-1.5 shrink-0 animate-pulse rounded-full bg-sky-500" />
            {present.length === 1
              ? `${present[0]?.userName} está contando`
              : `${present.map((p) => p.userName).join(", ")} están contando`}
          </p>
        ) : null}

        {!open ? (
          state.status === "CLOSED" ? (
            <p className="mt-3 text-sm text-muted">El conteo de hoy ya se cerró.</p>
          ) : (
            <button
              type="button"
              onClick={openToday}
              disabled={busy}
              className="mt-3 w-full rounded-xl bg-volt px-4 py-3 text-sm font-bold text-white disabled:opacity-50"
            >
              {busy ? "Abriendo el conteo de hoy…" : "Abrir el conteo de hoy"}
            </button>
          )
        ) : null}
      </Card>

      {open ? (
        <>
          <button
            type="button"
            onClick={() => setScanning(true)}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-volt px-4 py-4 text-base font-black text-white"
          >
            <ScanLine size={20} />
            Escanear marbete
          </button>

          {first ? (
            <Card className="p-4 text-sm text-muted">
              <p className="font-bold text-ink">El juego de {state.section} se arma solo</p>
              <p className="mt-1">
                Escanea los marbetes de la sección y se van agregando. A partir de mañana ya salen
                aquí precargados y solo hay que contarlos.
              </p>
            </Card>
          ) : null}

          <SummaryBar summary={state.summary} />

          <div className="space-y-2">
            {state.rows.map((row) => (
              <RowCard
                key={row.number}
                row={row}
                rows={state.rows}
                onEdit={() => setEditing(row)}
                contando={contandoPorMarbete.get(row.number)}
                porEnviar={pendientes.some((nota) => nota.numero === row.number)}
              />
            ))}
          </div>

          <CopyCount rows={state.rows} />
        </>
      ) : null}

      <AnimatePresence>
        {scanning ? <ScannerOverlay onScan={handleScan} onClose={() => setScanning(false)} /> : null}
      </AnimatePresence>

      <AnimatePresence>
        {editing ? (
          <CaptureSheet
            row={editing}
            rows={state.rows}
            busy={busy}
            // Quitar o cambiar la etiqueta mueve posiciones de todos: solo con el conteo en línea.
            canRemove={manager && editing.position > 0 && state.countId !== null && !sinRed}
            onClose={cerrarEditor}
            onSave={async (patch) => {
              await save(editing.number, patch);
              cerrarEditor();
            }}
            onRemove={async () => {
              await remove(editing.number);
              cerrarEditor();
            }}
            onRenumber={async (newNumber) => {
              await renumber(editing.number, newNumber);
              cerrarEditor();
            }}
          />
        ) : null}
      </AnimatePresence>
    </div>
  );
}

function CopyCount({ rows }: { rows: DailyRow[] }) {
  const tono = useTono();
  const [copied, setCopied] = useState(false);
  const [fallback, setFallback] = useState("");
  const { text, positions, pending } = copyLines(rows);

  async function copy() {
    setFallback("");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Safari en PWA a veces niega el portapapeles. Antes que dejarlo sin
      // salida, se muestra el texto para copiarlo a mano.
      setFallback(text);
    }
  }

  if (positions === 0) return null;

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={copy}
        className="flex w-full items-center justify-center gap-2 rounded-xl border border-line px-4 py-3 text-sm font-bold text-ink"
      >
        {copied ? <CheckCircle2 size={16} className={tono("text-mint", "text-emerald-600")} /> : <Copy size={16} />}
        {copied ? `Copiado · ${positions} marbetes` : "Copiar conteo"}
      </button>
      <p className="text-center text-xs text-muted">
        Pégalo en la columna de piezas del Excel, en el renglón del marbete 1.
        {pending > 0 ? ` ${pending} sin contar van en blanco para no recorrer los demás.` : ""}
      </p>
      {fallback ? (
        <textarea
          readOnly
          value={fallback}
          rows={Math.min(positions, 12)}
          onFocus={(event) => event.currentTarget.select()}
          className="w-full rounded-xl border border-line bg-panel p-3 text-sm tabular-nums text-ink"
        />
      ) : null}
    </div>
  );
}

function SummaryBar({ summary }: { summary: DailySummary }) {
  const tono = useTono();
  return (
    <Card className="grid grid-cols-3 gap-3 p-4 text-center">
      <div>
        <p className="text-xs font-bold uppercase text-muted">Contados</p>
        <p className="text-lg font-black text-ink">
          {summary.counted}/{summary.tags}
        </p>
      </div>
      <div>
        <p className="text-xs font-bold uppercase text-muted">Neto</p>
        <p className="text-lg font-black text-ink">{summary.net === 0 ? "0" : -summary.net}</p>
      </div>
      <div>
        <p className="text-xs font-bold uppercase text-muted">Sin explicar</p>
        <p className={`text-lg font-black ${summary.unexplained > 0 ? tono("text-orchid", "text-rose-600") : tono("text-mint", "text-emerald-600")}`}>
          {summary.unexplained}
        </p>
      </div>
      {summary.drops > 0 || summary.gains > 0 ? (
        <p className="col-span-3 text-xs text-muted">
          Bajaron {summary.drops} piezas y subieron {summary.gains}.
          {summary.net === 0 && summary.drops > 0
            ? " Se movió entre marbetes: la sección no perdió piezas."
            : ""}
        </p>
      ) : null}
      {summary.toReview > 0 ? (
        <p className={`col-span-3 text-xs font-semibold ${tono("text-ember", "text-amber-700")}`}>
          {summary.toReview} justificación(es) por revisar.
        </p>
      ) : null}
    </Card>
  );
}

function RowCard({
  row,
  rows,
  onEdit,
  contando,
  porEnviar
}: {
  row: DailyRow;
  rows: DailyRow[];
  onEdit: () => void;
  /** Nombre de quien tiene este marbete abierto ahora mismo, si hay alguien. */
  contando?: string;
  /** Contado en este teléfono y todavía sin llegar al servidor. */
  porEnviar: boolean;
}) {
  const tono = useTono();
  const movement = rowMovement(row);
  const check = checkRow(row, rows);
  const pendingSlot = nextSlot(row);

  return (
    <button
      type="button"
      onClick={onEdit}
      className="flex w-full items-center gap-3 rounded-2xl border border-line bg-panel p-3 text-left"
    >
      <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-panel">
        <span className="text-base font-black text-ink">{row.position || "—"}</span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-bold text-ink">
          {row.label ?? `Marbete ${row.position || row.number}`}
        </p>
        <p className="text-xs text-muted">
          Etiqueta {row.number} · antes {row.previous ?? "—"} · hoy {row.current ?? "—"}
        </p>
        {porEnviar ? <p className="mt-0.5 text-xs font-semibold text-volt">Por enviar</p> : null}
        {/* Quién lo tiene abierto ahora mismo. Va ANTES del estado del conteo
            porque es lo que evita el trabajo repetido: si Angie está en el 7,
            no hay que entrar a contarlo también. Nunca dice cuánto lleva
            tecleado — el conteo es ciego. */}
        {contando ? (
          <p className="mt-0.5 flex items-center gap-1.5 text-xs font-semibold text-sky-700">
            <span className="inline-block size-1.5 shrink-0 animate-pulse rounded-full bg-sky-500" />
            {contando} está contando este marbete
          </p>
        ) : null}
        {/* Qué conteo falta. Es lo que la persona necesita saber de un vistazo
            cuando va pasando marbete por marbete con la lista en la mano. */}
        {row.needsRecount ? (
          <p className={`mt-0.5 text-xs font-semibold ${tono("text-ember", "text-amber-700")}`}>
            1º {row.count1} y 2º {row.count2} no coinciden · falta el 3º
          </p>
        ) : pendingSlot !== null && row.count1 !== null ? (
          <p className="mt-0.5 text-xs text-muted">Falta el {pendingSlot}º conteo</p>
        ) : null}
        {check.status !== "NONE" ? (
          <p
            className={`mt-0.5 text-xs font-semibold ${
              check.status === "OK"
                ? tono("text-mint", "text-emerald-700")
                : check.status === "PENDING"
                  ? tono("text-orchid", "text-rose-700")
                  : tono("text-ember", "text-amber-700")
            }`}
          >
            {check.detail}
          </p>
        ) : null}
      </div>
      <div className="shrink-0 text-right">
        <p
          className={`text-base font-black ${
            movement === null ? "text-muted" : movement < 0 ? tono("text-orchid", "text-rose-600") : movement > 0 ? tono("text-mint", "text-emerald-600") : "text-muted"
          }`}
        >
          {movement === null ? "—" : movement > 0 ? `+${movement}` : movement}
        </p>
      </div>
    </button>
  );
}

function CaptureSheet({
  row,
  rows,
  busy,
  canRemove,
  onClose,
  onSave,
  onRemove,
  onRenumber
}: {
  row: DailyRow;
  rows: DailyRow[];
  busy: boolean;
  canRemove: boolean;
  onClose: () => void;
  onSave: (patch: { pieces?: number; slot?: 1 | 2 | 3; reason?: string | null; reasonRef?: string | null }) => void;
  onRemove: () => void;
  onRenumber: (newNumber: number) => void;
}) {
  const tono = useTono();
  /*
   * Qué conteo se está capturando. Arranca en el que toca: 1º si no hay nada,
   * 2º si ya hay uno, 3º solo cuando el 2º no coincidió con el 1º.
   *
   * ⚠️ El campo de piezas nace VACÍO, no con lo ya contado. Es un conteo ciego:
   * enseñarle a la segunda persona lo que puso la primera convierte el recuento
   * en una confirmación, que es justo lo que no sirve.
   */
  const pending = nextSlot(row) ?? 1;
  const [slot, setSlot] = useState<1 | 2 | 3>(pending);
  const [pieces, setPieces] = useState("");
  const [reason, setReason] = useState<DropReason | "">(row.reason ?? "");
  const [reasonRef, setReasonRef] = useState(row.reasonRef ?? "");
  const [newNumber, setNewNumber] = useState("");
  const inset = useKeyboardInset();
  const already = slot === 1 ? row.count1 : slot === 2 ? row.count2 : row.count3;

  const typed = pieces.trim() === "" ? null : Number(pieces.replace(/\D/g, ""));
  // El motivo se pide con lo que se está tecleando, no con lo ya guardado: así
  // aparece en cuanto el número baja, sin tener que guardar primero para verlo.
  const movement = row.previous === null || typed === null ? null : typed - row.previous;
  const dropped = movement !== null && movement < 0;

  const preview = checkRow({ ...row, current: typed, reason: reason || null, reasonRef }, rows);

  return createPortal(
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-80 flex items-end bg-black/40"
      onClick={onClose}
    >
      <motion.div
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        onClick={(event) => event.stopPropagation()}
        className="w-full rounded-t-3xl bg-card p-5"
        style={{ paddingBottom: `calc(env(safe-area-inset-bottom) + 20px + ${inset}px)` }}
      >
        <div className="mb-3 flex items-center justify-between">
          <div>
            <p className="text-base font-black text-ink">
              {row.label ?? `Marbete ${row.position || row.number}`}
            </p>
            <p className="text-xs text-muted">
              Etiqueta {row.number}
              {row.previous !== null ? ` · antes ${row.previous} piezas` : " · sin conteo anterior"}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="grid size-9 place-items-center rounded-full bg-panel">
            <X size={16} />
          </button>
        </div>

        <div className="mb-3 flex gap-1.5">
          {([1, 2, 3] as const).map((option) => {
            // El 3º solo se ofrece cuando hace falta desempate: pedirlo con el
            // 1º y el 2º ya cuadrados invita a «ajustar» un número que ya está
            // bien.
            const useful = option <= 2 || row.needsRecount || row.count3 !== null;
            if (!useful) return null;
            const done = option === 1 ? row.count1 : option === 2 ? row.count2 : row.count3;
            return (
              <button
                key={option}
                type="button"
                onClick={() => {
                  setSlot(option);
                  setPieces("");
                }}
                className={`flex-1 rounded-xl border px-2 py-2 text-xs font-bold ${
                  slot === option ? "border-volt bg-panel text-volt" : "border-line text-muted"
                }`}
              >
                {option}º conteo
                <span className="block text-[10px] font-semibold">
                  {done === null ? "pendiente" : "capturado"}
                </span>
              </button>
            );
          })}
        </div>

        {row.needsRecount ? (
          <p className={`mb-2 flex items-start gap-1.5 text-xs font-semibold ${tono("text-ember", "text-amber-700")}`}>
            <AlertTriangle size={14} className="mt-px shrink-0" />
            El 1º y el 2º no coincidieron. El 3º decide.
          </p>
        ) : null}

        <label className="block text-xs font-bold uppercase text-muted" htmlFor="daily-pieces">
          Piezas contadas · {slot}º conteo
        </label>
        <input
          id="daily-pieces"
          inputMode="numeric"
          autoFocus
          value={pieces}
          onChange={(event) => setPieces(event.target.value.replace(/\D/g, ""))}
          placeholder={already === null ? "" : "ya capturado, escribe para reemplazar"}
          className="mt-1 w-full rounded-xl border border-line px-4 py-3 text-2xl font-black text-ink"
        />

        {dropped ? (
          <div className="mt-4 space-y-2">
            <p className="flex items-center gap-1.5 text-sm font-bold text-ink">
              <AlertTriangle size={16} className={tono("text-ember", "text-amber-600")} />
              Bajó {-movement} pieza(s). ¿Por qué?
            </p>
            <div className="grid gap-1.5">
              {DROP_REASONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setReason(option)}
                  className={`rounded-xl border px-3 py-2 text-left text-sm font-semibold ${
                    reason === option ? "border-volt bg-panel text-volt" : "border-line text-ink"
                  }`}
                >
                  {REASON_LABEL[option]}
                </button>
              ))}
            </div>
            {reason && REASON_REF_LABEL[reason] ? (
              <input
                value={reasonRef}
                onChange={(event) => setReasonRef(event.target.value)}
                placeholder={REASON_REF_LABEL[reason]}
                className="w-full rounded-xl border border-line px-3 py-2 text-sm"
              />
            ) : null}
            {preview.status !== "NONE" ? (
              <p
                className={`flex items-start gap-1.5 text-xs font-semibold ${
                  preview.status === "OK" ? tono("text-mint", "text-emerald-700") : preview.status === "PENDING" ? tono("text-orchid", "text-rose-700") : tono("text-ember", "text-amber-700")
                }`}
              >
                {preview.status === "OK" ? <CheckCircle2 size={14} className="mt-px shrink-0" /> : <HelpCircle size={14} className="mt-px shrink-0" />}
                {preview.detail}
              </p>
            ) : null}
          </div>
        ) : null}

        <button
          type="button"
          disabled={busy || typed === null}
          onClick={() => onSave({ pieces: typed ?? undefined, slot, reason: reason || null, reasonRef })}
          className="mt-4 w-full rounded-xl bg-volt px-4 py-3 text-base font-black text-white disabled:opacity-50"
        >
          Guardar
        </button>

        {/*
          Quitar el marbete de la sección: se escaneó uno que no era. Solo
          gerencia, y con confirmación — borra también lo contado hoy.
        */}
        {canRemove ? (
          <div className="mt-3 space-y-2 border-t border-line pt-3">
            <p className="text-xs font-bold uppercase text-muted">Corregir el marbete</p>
            <div className="flex gap-2">
              <input
                inputMode="numeric"
                value={newNumber}
                onChange={(event) => setNewNumber(event.target.value.replace(/\D/g, ""))}
                placeholder={`Va la etiqueta ${row.number}`}
                className="flex-1 rounded-xl border border-line px-3 py-2 text-sm text-ink"
              />
              <button
                type="button"
                disabled={busy || newNumber.trim() === "" || Number(newNumber) === row.number}
                onClick={() => onRenumber(Number(newNumber))}
                className="rounded-xl border border-line px-3 py-2 text-sm font-bold text-ink disabled:opacity-40"
              >
                Cambiar
              </button>
            </div>
            <p className="text-xs text-muted">
              Se anotó mal la etiqueta. Las piezas contadas se quedan: se contaron en ese mueble.
            </p>

            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (confirm(`¿Quitar el marbete ${row.number} de la sección? Se borra lo que lleve contado hoy.`)) {
                  onRemove();
                }
              }}
              className={`flex w-full items-center justify-center gap-1.5 rounded-xl border border-line px-4 py-2.5 text-sm font-bold disabled:opacity-50 ${tono("text-orchid", "text-rose-600")}`}
            >
              <X size={16} />
              Quitar de la sección
            </button>
          </div>
        ) : null}
      </motion.div>
    </motion.div>,
    document.body
  );
}

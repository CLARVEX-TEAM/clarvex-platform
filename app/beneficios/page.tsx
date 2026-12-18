"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Baby,
  Bike,
  Car,
  Check,
  ChevronDown,
  Copy,
  Dumbbell,
  ExternalLink,
  Gift,
  GraduationCap,
  HeartPulse,
  Home,
  Laptop,
  Landmark,
  PawPrint,
  Plane,
  RefreshCw,
  Search,
  Shirt,
  Smartphone,
  Sparkles,
  Ticket,
  Utensils,
  type LucideIcon
} from "lucide-react";
import { MarcaClarvex } from "@/components/MarcaClarvex";
import { AppFrame, AppHeader, Card } from "@/components/ui";
import { coincide, diasParaVencer, type Beneficio, type Catalogo } from "@/lib/beneficios";
import { useSession } from "@/lib/use-session";

/**
 * Los beneficios de BenefitHub que Axo da a su gente, acercados al equipo.
 *
 * ⚠️ El catálogo llega de `/api/beneficios` y no de un import: lleva los
 * códigos de cupón, que no pueden acabar en un chunk público.
 *
 * El botón de cada tarjeta abre el convenio en el portal de Axo. Ahí cada quien
 * entra con su cuenta, que es donde viven las condiciones al día.
 */

type Respuesta = Catalogo & { hoy: string; portal: string; error?: string };

export default function BeneficiosPage() {
  const { session } = useSession({ redirectOnMissing: true });
  const [datos, setDatos] = useState<Respuesta | null>(null);
  const [error, setError] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [categoria, setCategoria] = useState<string | null>(null);

  useEffect(() => {
    if (!session) return;
    let vivo = true;
    (async () => {
      try {
        const respuesta = await fetch("/api/beneficios", { cache: "no-store" });
        const payload = (await respuesta.json()) as Respuesta;
        if (!vivo) return;
        if (!respuesta.ok) setError(payload.error ?? "No se pudieron cargar los beneficios.");
        else setDatos(payload);
      } catch {
        if (vivo) setError("No hay conexión. Vuelve a abrir Beneficios con señal.");
      }
    })();
    return () => {
      vivo = false;
    };
  }, [session]);

  const filtrando = busqueda.trim() !== "" || categoria !== null;
  const resultados = useMemo(() => {
    if (!datos || !filtrando) return [];
    return [...datos.destacados, ...datos.resto].filter(
      (b) => coincide(b, busqueda) && (!categoria || b.categorias.includes(categoria))
    );
  }, [datos, busqueda, categoria, filtrando]);

  return (
    <>
      <AppHeader title="Beneficios" subtitle="Descuentos por ser parte de Axo" backHref={session?.role === "ASESOR" ? "/advisor" : "/manager"} />
      <AppFrame>
        <Alianza />

        {error ? (
          <Card className="px-5 py-6 text-center text-sm font-semibold text-muted">{error}</Card>
        ) : !datos ? (
          <Card className="grid h-60 place-items-center">
            <RefreshCw size={20} className="animate-spin text-muted" />
          </Card>
        ) : (
          <>
            <label className="relative mb-3 block">
              <span className="sr-only">Buscar un beneficio</span>
              <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
              <input
                type="search"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Busca: óptica, gimnasio, sushi…"
                className="h-11 w-full rounded-2xl border border-line bg-panel pl-10 pr-3 text-sm font-semibold text-ink outline-hidden focus:border-volt"
              />
            </label>

            <div className="-mx-1 mb-4 flex gap-1.5 overflow-x-auto px-1 pb-1">
              {datos.categorias.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCategoria(categoria === c ? null : c)}
                  aria-pressed={categoria === c}
                  className={`min-h-9 shrink-0 rounded-full px-3 text-xs font-bold transition active:scale-95 ${categoria === c ? "bg-volt/15 text-ink ring-1 ring-volt/40" : "bg-panel text-muted ring-1 ring-line"}`}
                >
                  {c}
                </button>
              ))}
            </div>

            {filtrando ? (
              <Seccion titulo={`${resultados.length} ${resultados.length === 1 ? "beneficio" : "beneficios"}`}>
                {resultados.length === 0 ? (
                  <p className="px-1 py-6 text-center text-sm text-muted">
                    No hay beneficios con esa búsqueda. Prueba con otra palabra o quita la categoría.
                  </p>
                ) : (
                  resultados.map((b) => <Tarjeta key={b.id} b={b} hoy={datos.hoy} />)
                )}
              </Seccion>
            ) : (
              <>
                {datos.axo.length ? (
                  <Seccion titulo="Tu descuento de empleado" nota="Presenta tu credencial o tu recibo de Axo.">
                    {datos.axo.map((b) => (
                      <Tarjeta key={b.id} b={b} hoy={datos.hoy} />
                    ))}
                  </Seccion>
                ) : null}

                <Seccion titulo="Los más útiles para el equipo" nota="Cadenas con sucursal en Monterrey o que se usan en línea.">
                  {datos.destacados.map((b) => (
                    <Tarjeta key={b.id} b={b} hoy={datos.hoy} motivo={b.motivo} />
                  ))}
                </Seccion>

                <Seccion titulo={`Todos los demás (${datos.resto.length})`} nota="Revisa en cada uno si aplica en Monterrey: varios son solo de la Ciudad de México.">
                  {datos.resto.map((b) => (
                    <Tarjeta key={b.id} b={b} hoy={datos.hoy} />
                  ))}
                </Seccion>
              </>
            )}

            <a
              href={datos.portal}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-panel text-sm font-bold text-ink ring-1 ring-line"
            >
              Abrir el portal de BenefitHub <ExternalLink size={15} />
            </a>
            <p className="mt-3 px-3 text-center text-[11px] leading-relaxed text-muted/80">
              Si es tu primera vez, regístrate en el portal con tu nombre y correo. Las condiciones y la
              vigencia de cada convenio son las de BenefitHub.
            </p>
          </>
        )}
      </AppFrame>
    </>
  );
}

/**
 * La alianza en una franja blanca en los dos temas: el logo oficial de
 * BenefitHub es azul marino y no se recolorea.
 */
function Alianza() {
  return (
    <div className="mb-4 flex items-center justify-center gap-3 rounded-[22px] bg-white px-5 py-4 shadow-sm ring-1 ring-black/5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/branding/benefithub-logo.png" alt="BenefitHub" width={150} height={30} className="h-[26px] w-auto" />
      <span aria-hidden className="text-lg font-light text-slate-400">×</span>
      <MarcaClarvex alto={17} className="text-slate-900" />
    </div>
  );
}

function Seccion({ titulo, nota, children }: { titulo: string; nota?: string; children: React.ReactNode }) {
  return (
    <section className="mb-5">
      <h2 className="px-1 text-base font-bold text-ink">{titulo}</h2>
      {nota ? <p className="mb-2 px-1 text-xs text-muted">{nota}</p> : <div className="mb-2" />}
      <div className="grid gap-2">{children}</div>
    </section>
  );
}

/** Qué es el beneficio, cuando la marca no tiene logo. Gana la primera categoría. */
const ICONOS: Record<string, LucideIcon> = {
  Alimentos: Utensils,
  "Salud y Belleza": HeartPulse,
  Deportes: Dumbbell,
  "Educación y Cursos": GraduationCap,
  Viajes: Plane,
  Entretenimiento: Ticket,
  Moda: Shirt,
  Hogar: Home,
  Mascotas: PawPrint,
  Celulares: Smartphone,
  "Electrónica y Cómputo": Laptop,
  Oficina: Laptop,
  Autos: Car,
  "Bicis y Motos": Bike,
  Juguetes: Baby,
  "Soluciones Financieras": Landmark
};

function Emblema({ b }: { b: Beneficio }) {
  const [falla, setFalla] = useState(false);
  if (b.logo && !falla) {
    return (
      <span className="mt-0.5 grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-white ring-1 ring-black/5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={b.logo} alt="" width={36} height={36} loading="lazy" onError={() => setFalla(true)} className="size-9 object-contain" />
      </span>
    );
  }
  const Icono = b.tipo === "EMPLEADO_AXO" ? Sparkles : (b.categorias.map((c) => ICONOS[c]).find(Boolean) ?? Gift);
  return (
    <span className="mt-0.5 grid size-11 shrink-0 place-items-center rounded-xl bg-volt/10 text-volt">
      <Icono size={19} />
    </span>
  );
}

function Tarjeta({ b, hoy, motivo }: { b: Beneficio; hoy: string; motivo?: string }) {
  const [abierta, setAbierta] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const dias = diasParaVencer(b, hoy);

  async function copiar() {
    if (!b.codigo) return;
    try {
      await navigator.clipboard.writeText(b.codigo);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1800);
    } catch {
      // Sin permiso de portapapeles el código sigue a la vista para copiarlo a mano.
    }
  }

  return (
    <Card className="p-0">
      <button
        type="button"
        onClick={() => setAbierta(!abierta)}
        aria-expanded={abierta}
        className="flex w-full items-start gap-3 p-3.5 text-left"
      >
        <Emblema b={b} />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-ink">{b.marca}</span>
          <span className="block text-sm text-ink/85">{b.beneficio}</span>
          <span className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-[11px] font-semibold text-muted">
            {motivo ? <span>{motivo}</span> : null}
            {b.tipo === "CONVENIO_AXO" ? <span>Convenio Axo</span> : null}
            {dias !== null && dias <= 15 ? (
              <span className="text-amber-700 dark:text-amber-300">{dias === 0 ? "Vence hoy" : `Vence en ${dias} ${dias === 1 ? "día" : "días"}`}</span>
            ) : null}
          </span>
        </span>
        <ChevronDown size={18} className={`mt-1 shrink-0 text-muted transition ${abierta ? "rotate-180" : ""}`} />
      </button>

      {abierta ? (
        <div className="border-t border-line px-3.5 pb-3.5 pt-3">
          {b.codigo ? (
            <button
              type="button"
              onClick={() => void copiar()}
              className="mb-3 flex w-full items-center justify-between gap-2 rounded-xl bg-panel px-3 py-2.5 text-left ring-1 ring-line"
            >
              <span className="min-w-0">
                <span className="block text-[11px] font-semibold text-muted">Código o convenio</span>
                <span className="block break-all font-mono text-sm font-bold text-ink">{b.codigo}</span>
              </span>
              <span className="flex shrink-0 items-center gap-1 text-xs font-bold text-volt">
                {copiado ? <Check size={15} /> : <Copy size={15} />}
                {copiado ? "Copiado" : "Copiar"}
              </span>
            </button>
          ) : b.requisito ? (
            <p className="mb-3 rounded-xl bg-panel px-3 py-2.5 text-sm font-semibold text-ink ring-1 ring-line">
              Presenta tu {b.requisito.toLowerCase()}.
            </p>
          ) : null}

          <p className="whitespace-pre-line text-[13px] leading-relaxed text-muted">{b.comoUsar}</p>
          {b.vence ? (
            <p className="mt-2 text-xs font-semibold text-muted">
              Vigente hasta el{" "}
              {new Intl.DateTimeFormat("es-MX", { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${b.vence}T00:00:00Z`))}
            </p>
          ) : null}

          <div className="mt-3 grid gap-2">
            <a
              href={b.portal}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-volt text-sm font-bold text-white"
            >
              Usar en BenefitHub <ExternalLink size={15} />
            </a>
            {b.cupon ? (
              <a
                href={b.cupon}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-10 items-center justify-center gap-2 rounded-xl bg-panel text-sm font-bold text-ink ring-1 ring-line"
              >
                Cupón y sucursales <ExternalLink size={14} />
              </a>
            ) : null}
          </div>
        </div>
      ) : null}
    </Card>
  );
}

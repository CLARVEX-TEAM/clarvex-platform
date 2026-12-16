import React from "react";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { firstName } from "@/lib/weekly-close";
import {
  analizarSemana,
  entradaSalida,
  etiquetaTurno,
  horasAmPm,
  rangoSemana,
  totalMetas,
  trabajaEseDia,
  type DiaHorario,
  type DiaMeta,
  type DiaVenta
} from "@/lib/whatsapp-mensajes";
import { pesos, porcentaje } from "@/lib/whatsapp-formato";

/**
 * Las tarjetas en imagen de las metas y del cierre de semana: claras,
 * con el encabezado de pliegues del inicio de sesión y la marca de Clarvex One.
 *
 * ⚠️ **Las cifras las dibuja el código, nunca un modelo de imagen.** Un modelo
 * escribe «$9,15S» con toda la confianza del mundo, y esto es dinero.
 *
 * ⚠️ Sin emojis: el motor de imagen no los trae y los dejaría como cuadros.
 */

export const ANCHO = 1080;
export const ALTO = 1350;
const DIAS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

export const C = {
  fondo: "#F7F6F2",
  tinta: "#1E2433",
  suave: "#6B7280",
  tenue: "#A8AEBB",
  linea: "#EEEDE8",
  blanco: "#FFFFFF",
  lavanda: "#E8E3FF",
  lavandaTinta: "#5B4BC4",
  cielo: "#DCEBFF",
  cieloTinta: "#2F6FD6",
  menta: "#D7F2E4",
  mentaTinta: "#1F7A4D",
  durazno: "#FFE5D6",
  duraznoTinta: "#B5562A",
  limon: "#FFF1C7",
  limonTinta: "#946A00",
  rosa: "#FDDDE1",
  rosaTinta: "#B4233C"
};

/** Pastel del estado: el mismo corte del semáforo de la app (100 % y 85 %). */
function estado(pct: number | null): { fondo: string; tinta: string; barra: string } {
  if (pct === null) return { fondo: C.linea, tinta: C.tenue, barra: "#E5E7EB" };
  if (pct >= 100) return { fondo: C.menta, tinta: C.mentaTinta, barra: "#9EDDBE" };
  if (pct >= 85) return { fondo: C.limon, tinta: C.limonTinta, barra: "#F3D37A" };
  return { fondo: C.rosa, tinta: C.rosaTinta, barra: "#F4B3BE" };
}

type Recursos = { fuentes: Array<{ name: string; data: Buffer; weight: 400 | 500 | 600 | 700 }>; logo: string; logoCampana: string };
let recursos: Promise<Recursos> | null = null;

/** Se leen una vez por proceso. */
export function cargarRecursos(): Promise<Recursos> {
  recursos ??= (async () => {
    const raiz = process.cwd();
    const fuente = (archivo: string) => readFile(path.join(raiz, "lib/assets/fuentes", archivo));
    const [r, m, s, b, logo, logoCampana] = await Promise.all([
      fuente("Geist-Regular.ttf"),
      fuente("Geist-Medium.ttf"),
      fuente("Geist-SemiBold.ttf"),
      fuente("Geist-Bold.ttf"),
      readFile(path.join(raiz, "public/branding/clarvex-one-tinta.png")),
      readFile(path.join(raiz, "lib/assets/tailored-help-logo.png"))
    ]);
    return {
      fuentes: [
        { name: "Geist", data: r, weight: 400 },
        { name: "Geist", data: m, weight: 500 },
        { name: "Geist", data: s, weight: 600 },
        { name: "Geist", data: b, weight: 700 }
      ],
      logo: `data:image/png;base64,${logo.toString("base64")}`,
      logoCampana: `data:image/png;base64,${logoCampana.toString("base64")}`
    };
  })();
  return recursos;
}

async function aPng(nodo: React.ReactElement, alto = ALTO): Promise<Buffer> {
  const { fuentes } = await cargarRecursos();
  const respuesta = new ImageResponse(nodo, { width: ANCHO, height: alto, fonts: fuentes });
  return Buffer.from(await respuesta.arrayBuffer());
}

const HEXAGONO = "M108 171 L256 86 L403 171 L210 283 L210 226 L303 173 L256 146 L161 201 L161 312 L256 368 L304 340 L304 283 L403 341 L256 426 L108 342 Z";

/** La marca de Clarvex One, la misma que el menú de Retool. `clara`: sobre fondo oscuro. */
function MarcaOne(props: { alto: number; clara?: boolean }) {
  const a = props.alto;
  return (
    <div style={{ display: "flex", alignItems: "center" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: a, height: a, borderRadius: a, background: props.clara ? "#FFFFFF" : "#1C1C1E" }}>
        <svg width={a * 0.46} height={a * 0.52} viewBox="96 76 320 360">
          <path d={HEXAGONO} fill={props.clara ? "#1C1C1E" : "#FFFFFF"} />
        </svg>
      </div>
      <span style={{ fontSize: a * 0.66, fontWeight: 500, letterSpacing: -a * 0.022, marginLeft: a * 0.25, color: props.clara ? "#FFFFFF" : "#1C1C1E" }}>Clarvex</span>
      <span style={{ fontSize: a * 0.66, letterSpacing: -a * 0.022, marginLeft: a * 0.15, color: props.clara ? "#DFE9FF" : "#6F6F6B" }}>One</span>
    </div>
  );
}

const PAPEL = "#FBFAF7";
const ALTO_ENCABEZADO = 372;

/** Los pliegues azules del inicio de sesión, con la hoja clara encima. Va primero y FUERA del margen. */
function Pliegues() {
  return (
    <div
      style={{
        display: "flex",
        position: "absolute",
        top: 0,
        left: 0,
        width: ANCHO,
        height: ALTO_ENCABEZADO,
        backgroundImage:
          "linear-gradient(150deg, #8FEBFF 0%, #8FEBFF 14%, #719CFF 14.2%, #719CFF 34%, #1844D8 34.2%, #1844D8 60%, #4F7CF3 60.2%, #4F7CF3 78%, #16289C 78.2%, #16289C 100%)"
      }}
    >
      <div style={{ display: "flex", position: "absolute", bottom: 0, left: 0, width: ANCHO, height: 46, borderTopLeftRadius: 46, borderTopRightRadius: 46, background: PAPEL }} />
    </div>
  );
}

/** Marca a la izquierda y, a la derecha, la semana o la fecha. */
function Encabezado(props: { derecha: string }) {
  return (
    <div style={{ display: "flex", width: "100%", alignItems: "center", justifyContent: "space-between" }}>
      <div style={{ display: "flex", padding: "8px 26px 8px 8px", borderRadius: 999, background: "#1C1C1E" }}>
        <MarcaOne alto={52} clara />
      </div>
      <span style={{ fontSize: 26, fontWeight: 600, color: "#FFFFFF" }}>{props.derecha}</span>
    </div>
  );
}

function Marco(props: { tienda: string; chip: string; children: React.ReactNode }) {
  return (
    <div style={{ display: "flex", width: ANCHO, height: ALTO, position: "relative", background: PAPEL, fontFamily: "Geist", color: C.tinta }}>
      <Pliegues />
      <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", padding: "48px 56px 40px" }}>
        <Encabezado derecha={props.chip} />
        {props.children}
        <div style={{ display: "flex", marginTop: "auto", justifyContent: "space-between", fontSize: 22, color: C.suave }}>
          <span>team.clarvex.tech</span>
          <span>{props.tienda}</span>
        </div>
      </div>
    </div>
  );
}

function Titulo(props: { texto: string; nombre?: string; rango: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", marginTop: 44, paddingBottom: 14, color: "#FFFFFF" }}>
      <span style={{ fontSize: 84, fontWeight: 700, letterSpacing: -3.5, lineHeight: 1 }}>{props.texto}</span>
      <span style={{ fontSize: 34, fontWeight: 500, marginTop: 14 }}>{props.nombre ? `${props.nombre}, ${props.rango}` : props.rango}</span>
    </div>
  );
}

function Tarjeta(props: { children: React.ReactNode; margenArriba?: number; relleno?: string }) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        marginTop: props.margenArriba ?? 36,
        padding: props.relleno ?? "28px 36px",
        borderRadius: 40,
        background: C.blanco,
        border: `1px solid ${C.linea}`,
        boxShadow: "0 18px 50px rgba(30,36,51,0.06)"
      }}
    >
      {props.children}
    </div>
  );
}

function Barra(props: { fraccion: number; color: string; ancho?: number }) {
  const total = props.ancho ?? 240;
  const f = Math.max(0, Math.min(1, props.fraccion));
  return (
    <div style={{ display: "flex", width: total, height: 14, borderRadius: 999, background: "#F1F0EB" }}>
      <div style={{ display: "flex", width: f > 0 ? Math.max(f * total, 14) : 0, height: 14, borderRadius: 999, background: props.color }} />
    </div>
  );
}

function Fila(props: { primera: boolean; dia: Date; apagada: boolean; children: React.ReactNode; alto?: number }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        height: props.alto ?? 72,
        borderTop: props.primera ? "none" : `1px solid ${C.linea}`
      }}
    >
      <div style={{ display: "flex", alignItems: "baseline", width: 260 }}>
        <span style={{ fontSize: 31, fontWeight: 600, color: props.apagada ? C.tenue : C.tinta }}>{DIAS[props.dia.getUTCDay()]}</span>
        <span style={{ fontSize: 26, color: C.tenue, marginLeft: 10 }}>{props.dia.getUTCDate()}</span>
      </div>
      {props.children}
    </div>
  );
}

function Pastilla(props: { texto: string; fondo: string; tinta: string }) {
  return (
    <span style={{ fontSize: 24, fontWeight: 600, padding: "8px 18px", borderRadius: 999, background: props.fondo, color: props.tinta }}>
      {props.texto}
    </span>
  );
}

// ── Metas de la semana ──────────────────────────────────────────────────────

export async function tarjetaMetas(opciones: {
  nombre: string;
  tienda: string;
  semana: number;
  inicio: Date;
  fin: Date;
  dias: DiaMeta[];
  actualizacion: boolean;
}): Promise<Buffer> {
  const total = totalMetas(opciones.dias);
  const mayor = Math.max(1, ...opciones.dias.filter((d) => !d.descansa).map((d) => d.meta));
  return aPng(
    <Marco
      tienda={opciones.tienda}
      chip={`Semana ${opciones.semana}${opciones.actualizacion ? " · actualizada" : ""}`}
    >
      <Titulo texto="Tus metas" nombre={firstName(opciones.nombre)} rango={rangoSemana(opciones.inicio, opciones.fin)} />
      <Tarjeta margenArriba={40} relleno="30px 40px">
        <span style={{ fontSize: 24, color: C.suave, fontWeight: 500 }}>Meta de la semana</span>
        <span style={{ fontSize: 96, fontWeight: 700, letterSpacing: -3, lineHeight: 1.1, color: C.cieloTinta }}>{pesos(total)}</span>
      </Tarjeta>
      <Tarjeta margenArriba={24}>
        {opciones.dias.map((d, i) => (
          <Fila key={i} primera={i === 0} dia={d.fecha} apagada={d.descansa} alto={80}>
            {d.descansa ? (
              <Pastilla texto="Descanso" fondo="#F1F0EB" tinta={C.tenue} />
            ) : (
              <div style={{ display: "flex", alignItems: "center", flexGrow: 1, justifyContent: "space-between" }}>
                <Barra fraccion={d.meta / mayor} color="#B9D4FF" />
                <span style={{ fontSize: 34, fontWeight: 600 }}>{pesos(d.meta)}</span>
              </div>
            )}
          </Fila>
        ))}
      </Tarjeta>
    </Marco>
  );
}

// ── Cierre de semana ────────────────────────────────────────────────────────

export async function tarjetaCierre(opciones: {
  nombre: string;
  tienda: string;
  semana: number;
  inicio: Date;
  fin: Date;
  dias: DiaVenta[];
  ventaAnterior: number | null;
}): Promise<Buffer> {
  const a = analizarSemana(opciones.dias, opciones.ventaAnterior);
  const total = estado(a.pct);
  const datos: Array<{ etiqueta: string; valor: string; fondo: string; tinta: string }> = [
    { etiqueta: "Días en meta", valor: `${a.diasEnMeta} de ${a.diasTrabajados}`, fondo: C.menta, tinta: C.mentaTinta },
    { etiqueta: "Mejor día", valor: a.mejor ? DIAS[a.mejor.fecha.getUTCDay()] : "—", fondo: C.lavanda, tinta: C.lavandaTinta },
    {
      etiqueta: "Vs. semana pasada",
      valor: a.vsAnterior === null ? "—" : `${a.vsAnterior > 0 ? "+" : ""}${a.vsAnterior} %`,
      fondo: C.durazno,
      tinta: C.duraznoTinta
    }
  ];
  return aPng(
    <Marco
      tienda={opciones.tienda}
      chip={`Cierre · semana ${opciones.semana}`}
    >
      <Titulo texto="Tu semana" nombre={firstName(opciones.nombre)} rango={rangoSemana(opciones.inicio, opciones.fin)} />
      <Tarjeta margenArriba={30} relleno="28px 40px">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <span style={{ fontSize: 24, color: C.suave, fontWeight: 500 }}>Vendiste</span>
            <span style={{ fontSize: 64, fontWeight: 700, letterSpacing: -2, lineHeight: 1.1 }}>{pesos(a.venta)}</span>
            <span style={{ fontSize: 26, color: C.suave }}>de {pesos(a.meta)}</span>
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 200,
              height: 200,
              borderRadius: 200,
              background: total.fondo,
              color: total.tinta,
              fontSize: 60,
              fontWeight: 700,
              letterSpacing: -2
            }}
          >
            {a.pct === null ? "—" : `${a.pct}%`}
          </div>
        </div>
      </Tarjeta>
      <Tarjeta margenArriba={22} relleno="18px 36px">
        {opciones.dias.map((d, i) => {
          const apagada = d.descansa || !d.capturado;
          const pct = apagada ? null : porcentaje(d.venta, d.meta);
          const e = estado(pct);
          return (
            <Fila key={i} primera={i === 0} dia={d.fecha} apagada={apagada} alto={60}>
              {apagada ? (
                <Pastilla texto={d.descansa ? "Descanso" : "Sin captura"} fondo="#F1F0EB" tinta={C.tenue} />
              ) : (
                <div style={{ display: "flex", alignItems: "center", flexGrow: 1, justifyContent: "space-between" }}>
                  <Barra fraccion={d.meta > 0 ? d.venta / d.meta : 0} color={e.barra} ancho={200} />
                  <span style={{ fontSize: 30, fontWeight: 600, width: 170, display: "flex", justifyContent: "flex-end" }}>{pesos(d.venta)}</span>
                  <div style={{ display: "flex", width: 120, justifyContent: "flex-end" }}>
                    {pct === null ? null : <Pastilla texto={`${pct}%`} fondo={e.fondo} tinta={e.tinta} />}
                  </div>
                </div>
              )}
            </Fila>
          );
        })}
      </Tarjeta>
      <div style={{ display: "flex", marginTop: 22, gap: 16 }}>
        {datos.map((dato) => (
          <div
            key={dato.etiqueta}
            style={{ display: "flex", flexDirection: "column", flexGrow: 1, flexBasis: 0, padding: "20px 24px", borderRadius: 30, background: dato.fondo }}
          >
            <span style={{ fontSize: 21, color: dato.tinta, fontWeight: 500 }}>{dato.etiqueta}</span>
            <span style={{ fontSize: 34, fontWeight: 700, marginTop: 4, color: dato.tinta }}>{dato.valor}</span>
          </div>
        ))}
      </div>
    </Marco>
  );
}

// ── Horarios de la semana ───────────────────────────────────────────────────

/** Pastel por tipo de día: Laborando en cielo, Conteo en lavanda, Vacaciones y Pago día en durazno. */
function tonoTurno(status: string): { fondo: string; tinta: string } {
  if (status === "WORKING") return { fondo: C.cielo, tinta: C.cieloTinta };
  if (status === "INVENTORY") return { fondo: C.lavanda, tinta: C.lavandaTinta };
  if (status === "VACATION" || status === "PAID_DAY") return { fondo: C.durazno, tinta: C.duraznoTinta };
  return { fondo: "#F1F0EB", tinta: C.tenue };
}

/**
 * Como la hoja de horarios de la tienda: día, Entrada y Salida, y en los días
 * que no se trabaja la palabra de la hoja (Descanso, Vacaciones, Pago día…).
 */
export async function tarjetaHorarios(opciones: {
  nombre: string;
  tienda: string;
  semana: number;
  inicio: Date;
  fin: Date;
  dias: DiaHorario[];
  actualizacion: boolean;
}): Promise<Buffer> {
  const trabaja = opciones.dias.filter(trabajaEseDia).length;
  const COL = 190;
  return aPng(
    <Marco
      tienda={opciones.tienda}
      chip={`Semana ${opciones.semana}${opciones.actualizacion ? " · actualizada" : ""}`}
    >
      <Titulo texto="Tus horarios" nombre={firstName(opciones.nombre)} rango={rangoSemana(opciones.inicio, opciones.fin)} />
      <Tarjeta margenArriba={36} relleno="26px 40px">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ fontSize: 26, color: C.suave, fontWeight: 500 }}>Días laborando</span>
          <span style={{ fontSize: 72, fontWeight: 700, letterSpacing: -2, color: C.mentaTinta }}>{`${trabaja} de 7`}</span>
        </div>
      </Tarjeta>
      <Tarjeta margenArriba={22} relleno="16px 36px 22px">
        <div style={{ display: "flex", alignItems: "center", height: 54, fontSize: 22, fontWeight: 600, color: C.tenue, letterSpacing: 1.5 }}>
          <span style={{ width: 260 }}>DÍA</span>
          <div style={{ display: "flex", flexGrow: 1, justifyContent: "flex-end" }}>
            <span style={{ width: COL, display: "flex", justifyContent: "center" }}>ENTRADA</span>
            <span style={{ width: COL, display: "flex", justifyContent: "center" }}>SALIDA</span>
          </div>
        </div>
        {opciones.dias.map((d, i) => {
          const tono = tonoTurno(d.status);
          const es = entradaSalida(d);
          const pastilla = (texto: string, ancho: number) => (
            <span
              style={{
                display: "flex",
                justifyContent: "center",
                width: ancho,
                fontSize: 30,
                fontWeight: 600,
                padding: "10px 0",
                borderRadius: 999,
                background: tono.fondo,
                color: tono.tinta
              }}
            >
              {texto}
            </span>
          );
          return (
            <Fila key={i} primera={false} dia={d.fecha} apagada={!es} alto={78}>
              <div style={{ display: "flex", flexGrow: 1, justifyContent: "flex-end", gap: 14, alignItems: "center" }}>
                {es ? (
                  <div style={{ display: "flex", gap: 14 }}>
                    {pastilla(horasAmPm(es.entrada), COL - 14)}
                    {pastilla(horasAmPm(es.salida), COL - 14)}
                  </div>
                ) : (
                  pastilla(etiquetaTurno(d), COL * 2 - 14)
                )}
              </div>
            </Fila>
          );
        })}
        {opciones.dias.some((d) => d.status === "INVENTORY") ? (
          <span style={{ fontSize: 22, color: C.lavandaTinta, marginTop: 14 }}>Los días en lavanda son de Conteo.</span>
        ) : null}
      </Tarjeta>
    </Marco>
  );
}

// ── Horarios del equipo (al grupo) ──────────────────────────────────────────

const TURNOS = {
  abre: { fondo: "#CFEFFB", tinta: "#0B4561", nombre: "Abre" },
  medio: { fondo: "#DFE6FB", tinta: "#23387C", nombre: "Intermedio" },
  cierra: { fondo: "#1B46DD", tinta: "#FFFFFF", nombre: "Cierra" },
  todo: { fondo: "#12195C", tinta: "#8FEBFF", nombre: "Todo el día" },
  conteo: { fondo: "#E8E3FF", tinta: "#473A9E", nombre: "Conteo" },
  libre: { fondo: "#EFEDE6", tinta: "#625E51", nombre: "" }
} as const;
export type Turno = keyof typeof TURNOS;

/** Abre quien entra primero ESE día y cierra quien sale al último: así vale en temporada y fuera de ella. */
export function turnoDe(d: DiaHorario, delDia: DiaHorario[]): Turno {
  if (d.status === "INVENTORY") return "conteo";
  if (d.status !== "WORKING") return "libre";
  const laboran = delDia.filter((x) => x.status === "WORKING" && x.inicio && x.fin);
  const abre = Boolean(d.inicio) && laboran.every((x) => x.inicio! >= d.inicio!);
  const cierra = Boolean(d.fin) && laboran.every((x) => x.fin! <= d.fin!);
  return abre && cierra ? "todo" : abre ? "abre" : cierra ? "cierra" : "medio";
}

const ORDEN: Record<string, number> = { GERENTE: 0, SUBGERENTE: 1 };

/** La semana de toda la tienda en una tabla. La fecha de abajo dice de cuándo es: en el grupo quedan las anteriores. */
export async function tarjetaEquipo(opciones: {
  tienda: string;
  inicio: Date;
  fin: Date;
  personas: Array<{ nombre: string; role: string; dias: DiaHorario[] }>;
  ahora?: Date;
}): Promise<Buffer> {
  const personas = [...opciones.personas].sort(
    (a, b) => (ORDEN[a.role] ?? 2) - (ORDEN[b.role] ?? 2) || a.nombre.localeCompare(b.nombre, "es")
  );
  const CELDA = 122;
  const FILA = 112;
  const turnos = personas.map((p) => p.dias.map((d, i) => turnoDe(d, personas.map((x) => x.dias[i]))));
  const usados = (Object.keys(TURNOS) as Turno[]).filter((t) => t !== "libre" && turnos.some((f) => f.includes(t)));
  const actualizado = new Intl.DateTimeFormat("es-MX", { timeZone: "America/Monterrey", day: "numeric", month: "long" }).format(opciones.ahora ?? new Date());
  const hora = (texto: string) => {
    const [h, sufijo] = horasAmPm(texto).split(" ");
    return (
      <div style={{ display: "flex", alignItems: "baseline" }}>
        <span style={{ fontSize: 30, fontWeight: 600, letterSpacing: -0.8 }}>{h}</span>
        <span style={{ fontSize: 19, fontWeight: 500, marginLeft: 2 }}>{sufijo ?? ""}</span>
      </div>
    );
  };
  return aPng(
    <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", position: "relative", background: PAPEL, fontFamily: "Geist", color: "#111A31", padding: "48px 26px 40px" }}>
      <Pliegues />
      <div style={{ display: "flex", flexDirection: "column", padding: "0 24px", height: 322 }}>
        <Encabezado derecha={`Actualizado el ${actualizado}`} />
        <Titulo texto="Horarios" rango={rangoSemana(opciones.inicio, opciones.fin)} />
      </div>
      <div style={{ display: "flex", paddingLeft: 128, gap: 7, marginBottom: 12 }}>
        {personas[0]?.dias.map((d) => (
          <div key={d.fecha.toISOString()} style={{ display: "flex", flexDirection: "column", alignItems: "center", width: CELDA }}>
            <span style={{ fontSize: 26, fontWeight: 500 }}>{DIAS[d.fecha.getUTCDay()].slice(0, 3)}</span>
            <span style={{ fontSize: 40, fontWeight: 700, letterSpacing: -1.2, lineHeight: 1.1 }}>{d.fecha.getUTCDate()}</span>
          </div>
        ))}
      </div>
      {personas.map((p, i) => {
        const nombre = firstName(p.nombre);
        return (
          <div key={i} style={{ display: "flex", alignItems: "center", height: FILA }}>
            <span style={{ width: 128, fontSize: nombre.length > 8 ? 23 : 30, fontWeight: 600, letterSpacing: -0.9 }}>{nombre}</span>
            <div style={{ display: "flex", gap: 7 }}>
              {p.dias.map((d, j) => {
                const t = TURNOS[turnos[i][j]];
                const es = entradaSalida(d);
                return (
                  <div
                    key={j}
                    style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", width: CELDA, height: 104, borderRadius: "8px 24px 8px 24px", background: t.fondo, color: t.tinta }}
                  >
                    {es && d.inicio && d.fin ? hora(es.entrada) : null}
                    {es && d.inicio && d.fin ? hora(es.salida) : <span style={{ fontSize: 22, fontWeight: 500 }}>{es ? "Sin hora" : etiquetaTurno(d)}</span>}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
      <div style={{ display: "flex", marginTop: "auto", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", gap: 26 }}>
          {usados.map((t) => (
            <div key={t} style={{ display: "flex", alignItems: "center", gap: 11, fontSize: 26, fontWeight: 500 }}>
              <div style={{ display: "flex", width: 28, height: 28, borderRadius: 8, background: TURNOS[t].fondo }} />
              {TURNOS[t].nombre}
            </div>
          ))}
        </div>
        <span style={{ fontSize: 22, color: C.suave }}>{opciones.tienda}</span>
      </div>
    </div>,
    580 + personas.length * FILA
  );
}

// ── Tailored Help (al grupo) ────────────────────────────────────────────────

/**
 * El informe de Tailored Help para el grupo, con el estilo de la página de
 * Retool: crema y salvia, el logo de la campaña arriba y la semana en tira de
 * calendario (meta y lo juntado por día, en verde/amarillo/rojo).
 *
 * El ranking --de todos, gerencia y asesores-- solo aparece cuando alguien ya
 * juntó algo: un ranking de puros $0 no informa nada y se lee como regaño. En
 * su lugar va la meta de la semana que viene.
 */
export async function tarjetaCampana(opciones: {
  tienda: string;
  semana: number;
  dias: Array<{ fecha: Date; meta: number; total: number; capturado: boolean }>;
  ranking: Array<{ nombre: string; total: number; donativos: number }>;
  totalSemana: number;
  metaSemana: number;
  totalCampana: number;
  /** Meta de la semana siguiente, si ya está cargada. */
  proximaMeta?: number | null;
}): Promise<Buffer> {
  const SALVIA = "#5F7464";
  const CREMA = "#FBF8F2";
  const { fuentes, logoCampana } = await cargarRecursos();
  const pct = opciones.metaSemana > 0 ? Math.round((opciones.totalSemana / opciones.metaSemana) * 100) : null;
  const ancho = opciones.metaSemana > 0 ? Math.min(1, opciones.totalSemana / opciones.metaSemana) : 0;
  const conRanking = opciones.ranking.some((p) => p.total > 0);
  const MEDALLAS = ["#E9C46A", "#C9CED6", "#D9A27A"];
  const LETRA = ["D", "L", "M", "M", "J", "V", "S"];
  const tonoDia = (d: { meta: number; total: number; capturado: boolean }) => {
    if (!d.capturado || d.meta <= 0) return { fondo: "#F1EFE8", tinta: "#8A8F98" };
    const p = d.total / d.meta;
    if (p >= 1) return { fondo: "#D7F2E4", tinta: "#1F7A4D" };
    if (p >= 0.85) return { fondo: "#FFF1C7", tinta: "#946A00" };
    return { fondo: "#FDDDE1", tinta: "#B4233C" };
  };

  const nodo = (
    <div style={{ display: "flex", flexDirection: "column", width: ANCHO, height: ALTO, background: CREMA, fontFamily: "Geist", color: C.tinta, padding: "56px 64px 48px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- motor de imagen, no una página */}
        <img src={logoCampana} width={430} height={124} alt="" />
        <span style={{ fontSize: 24, fontWeight: 600, padding: "12px 24px", borderRadius: 999, background: "#E6EDE6", color: SALVIA }}>
          {`Semana ${opciones.semana}`}
        </span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 18 }}>
        <svg width="28" height="25" viewBox="0 0 24 21">
          <path d="M12 21 1.7 10.6A6 6 0 0 1 12 3.1a6 6 0 0 1 10.3 7.5Z" fill={SALVIA} />
        </svg>
        <span style={{ fontSize: 26, color: SALVIA, fontWeight: 600, letterSpacing: 0.5 }}>¡Juntos construimos futuros!</span>
      </div>

      <div style={{ display: "flex", flexDirection: "column", marginTop: 26, padding: "28px 36px", borderRadius: 36, background: "#FFFFFF" }}>
        <span style={{ fontSize: 24, color: C.suave, fontWeight: 500 }}>Donativos de la semana</span>
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 16 }}>
            <span style={{ fontSize: 96, fontWeight: 700, letterSpacing: -3, color: SALVIA, lineHeight: 1.05 }}>{pesos(opciones.totalSemana)}</span>
            <span style={{ fontSize: 30, color: C.suave }}>de {pesos(opciones.metaSemana)}</span>
          </div>
          <span style={{ fontSize: 48, fontWeight: 700, color: SALVIA, paddingBottom: 14 }}>{pct === null ? "" : `${pct}%`}</span>
        </div>
        <div style={{ display: "flex", marginTop: 16, width: "100%", height: 20, borderRadius: 999, background: "#E6EDE6" }}>
          <div style={{ display: "flex", width: `${ancho > 0 ? Math.max(ancho * 100, 3) : 0}%`, height: 20, borderRadius: 999, background: SALVIA }} />
        </div>
      </div>

      {/* La semana como en el calendario de Retool */}
      <div style={{ display: "flex", gap: 12, marginTop: 22 }}>
        {opciones.dias.map((d, i) => {
          const t = tonoDia(d);
          return (
            <div
              key={i}
              style={{ display: "flex", flexDirection: "column", flexGrow: 1, flexBasis: 0, alignItems: "center", padding: "16px 0 14px", borderRadius: 24, background: "#FFFFFF", border: "1px solid #EEEDE8" }}
            >
              <span style={{ fontSize: 20, fontWeight: 600, color: C.tenue }}>{LETRA[d.fecha.getUTCDay()]}</span>
              <span style={{ fontSize: 30, fontWeight: 700, marginTop: 2 }}>{d.fecha.getUTCDate()}</span>
              <span style={{ fontSize: 17, color: C.tenue, marginTop: 4 }}>{`meta ${pesos(d.meta)}`}</span>
              <span style={{ fontSize: 20, fontWeight: 700, marginTop: 8, padding: "4px 12px", borderRadius: 999, background: t.fondo, color: t.tinta }}>
                {d.capturado ? pesos(d.total) : "$0"}
              </span>
            </div>
          );
        })}
      </div>

      {conRanking ? (
        <div style={{ display: "flex", flexDirection: "column", marginTop: 22, padding: "16px 36px", borderRadius: 36, background: "#FFFFFF" }}>
          <span style={{ fontSize: 21, fontWeight: 600, color: C.tenue, letterSpacing: 1.5, marginBottom: 4 }}>RANKING DE LA SEMANA</span>
          {opciones.ranking.slice(0, 6).map((p, i) => (
            <div key={p.nombre} style={{ display: "flex", alignItems: "center", height: 58, borderTop: i === 0 ? "none" : `1px solid ${C.linea}` }}>
              <span
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: 42,
                  height: 42,
                  borderRadius: 42,
                  fontSize: 22,
                  fontWeight: 700,
                  background: i < 3 && p.total > 0 ? MEDALLAS[i] : "#F1F0EB",
                  color: i < 3 && p.total > 0 ? "#FFFFFF" : C.tenue
                }}
              >
                {i + 1}
              </span>
              <span style={{ fontSize: 28, fontWeight: 600, marginLeft: 18, flexGrow: 1 }}>{firstName(p.nombre)}</span>
              <span style={{ fontSize: 28, fontWeight: 700, color: p.total > 0 ? C.tinta : C.tenue }}>{pesos(p.total)}</span>
            </div>
          ))}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", marginTop: 22, padding: "28px 36px", borderRadius: 36, background: "#FFFFFF" }}>
          <span style={{ fontSize: 32, fontWeight: 700 }}>¡Arranquemos con todo!</span>
          <span style={{ fontSize: 25, color: C.suave, marginTop: 10, lineHeight: 1.35 }}>
            En cada cobro invitemos al cliente a donar en caja. Gerencia y asesores: todos sumamos.
          </span>
          {opciones.proximaMeta ? (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 20, padding: "16px 22px", borderRadius: 22, background: "#E6EDE6" }}>
              <span style={{ fontSize: 24, color: SALVIA, fontWeight: 600 }}>Meta de la próxima semana</span>
              <span style={{ fontSize: 34, color: SALVIA, fontWeight: 700 }}>{pesos(opciones.proximaMeta)}</span>
            </div>
          ) : null}
        </div>
      )}

      <div style={{ display: "flex", marginTop: "auto", alignItems: "center", justifyContent: "space-between" }}>
        <span style={{ fontSize: 22, color: C.suave }}>{`Desde que arrancó: ${pesos(opciones.totalCampana)} para Christel House México`}</span>
        <MarcaOne alto={40} />
      </div>
    </div>
  );
  const respuesta = new ImageResponse(nodo, { width: ANCHO, height: ALTO, fonts: fuentes });
  return Buffer.from(await respuesta.arrayBuffer());
}

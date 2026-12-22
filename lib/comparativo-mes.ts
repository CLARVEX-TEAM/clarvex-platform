import { accruedCommission, commissionReference, formatCommissionLevel, rulePayout, type CommissionBasis } from "@/lib/commission";
import { reconstructRdvWeek } from "@/lib/rdv-week";
import { retailMonthBoundsFor } from "@/lib/report-deadlines";
import { hasIndividualCapture } from "@/lib/sales-capture";
import type { CommissionRule, Role } from "@/lib/types";
import { firstName } from "@/lib/weekly-close";

/**
 * El mes retail en curso contra el año anterior, día por día y en vivo.
 *
 * Se compara contra los mismos días de la SEMANA: 364 días atrás, no la misma
 * fecha. Un sábado de temporada contra un viernes no dice nada.
 *
 * ⚠️ El día de hoy va aparte: su venta sigue subiendo y contra un día completo
 * del año anterior siempre saldría perdiendo. Entra a la comparación mañana.
 *
 * Sin Prisma a propósito, para poder probarlo.
 */

const DIA_MS = 86_400_000;
export const DIAS_AL_ANIO_ANTERIOR = 364;

export type CifrasDia = { venta: number; meta: number; tickets: number; piezas: number; trafico: number | null };
/** Por fecha AAAA-MM-DD. Días de antes de que Clarvex los guardara (salen del RDV). */
export type Historico = Record<string, CifrasDia>;

export type FilaComparativo = {
  date: Date;
  userId: string;
  salesCapturedAt?: Date | null;
  dailySales: unknown;
  dailyGoal: unknown;
  commissionMinimum?: unknown;
  transactions: number;
  pieces: number;
  traffic: number | null;
  user: { name: string; role: Role; photoUrl: string | null };
};

export type EstadoDia = "cerrado" | "hoy" | "sin-captura" | "por-venir";

export type DiaComparado = {
  fecha: string;
  fechaAnterior: string;
  semana: number;
  estado: EstadoDia;
  /** null mientras nadie la cargue: no es lo mismo que una meta de cero. */
  meta: number | null;
  actual: CifrasDia | null;
  anterior: CifrasDia | null;
};

export type PersonaComparada = {
  userId: string;
  nombre: string;
  role: Role;
  photoUrl: string | null;
  venta: number;
  meta: number;
  minimo: number | null;
};

export type Comparativo = {
  inicio: string;
  fin: string;
  hoy: string;
  dias: DiaComparado[];
  personas: PersonaComparada[];
};

const clave = (fecha: Date) => fecha.toISOString().slice(0, 10);
const centavos = (valor: number) => Math.round(valor * 100) / 100;
const suma = <T>(filas: T[], campo: (fila: T) => number) => filas.reduce((total, fila) => total + campo(fila), 0);

const captura = (fila: FilaComparativo) => hasIndividualCapture({
  salesCapturedAt: fila.salesCapturedAt, dailySales: Number(fila.dailySales), transactions: fila.transactions, pieces: fila.pieces
});

/** Ventanas a consultar: el mes retail que contiene `hoy` y sus días espejo. */
export function ventanasDelComparativo(hoy: Date) {
  const { start, end } = retailMonthBoundsFor(hoy);
  const atras = (fecha: Date) => new Date(fecha.getTime() - DIAS_AL_ANIO_ANTERIOR * DIA_MS);
  return { actual: { desde: start, hasta: end }, anterior: { desde: atras(start), hasta: atras(end) } };
}

function porDia(filas: FilaComparativo[]) {
  const dias = new Map<string, FilaComparativo[]>();
  for (const fila of filas) {
    const fecha = clave(fila.date);
    const lista = dias.get(fecha);
    if (lista) lista.push(fila);
    else dias.set(fecha, [fila]);
  }
  return dias;
}

/** Sin una sola captura individual devuelve null: Cuota Justa siembra filas con la pura meta. */
function cifras(filas: FilaComparativo[] | undefined): CifrasDia | null {
  if (!filas?.some(captura)) return null;
  // El tráfico es de la TIENDA y viene repetido en cada fila: se toma, no se suma.
  const trafico = filas.reduce<number | null>((mayor, fila) => fila.traffic === null ? mayor : Math.max(mayor ?? 0, fila.traffic), null);
  return {
    venta: centavos(suma(filas, (f) => Number(f.dailySales))),
    meta: centavos(suma(filas, (f) => Number(f.dailyGoal))),
    tickets: suma(filas, (f) => f.transactions),
    piezas: suma(filas, (f) => f.pieces),
    trafico
  };
}

export function construirComparativo({ hoy, filas, filasAnterior, historico }: {
  hoy: Date; filas: FilaComparativo[]; filasAnterior: FilaComparativo[]; historico: Historico;
}): Comparativo {
  const { actual: { desde, hasta } } = ventanasDelComparativo(hoy);
  const delMes = filas.filter((fila) => fila.date >= desde && fila.date <= hasta);
  const actuales = porDia(delMes);
  const anteriores = porDia(filasAnterior);
  const hoyClave = clave(hoy);

  const dias: DiaComparado[] = [];
  for (let t = desde.getTime(); t <= hasta.getTime(); t += DIA_MS) {
    const dia = new Date(t);
    const fecha = clave(dia);
    const fechaAnterior = clave(new Date(t - DIAS_AL_ANIO_ANTERIOR * DIA_MS));
    const delDia = actuales.get(fecha);
    const actual = cifras(delDia);
    const meta = centavos(suma(delDia ?? [], (f) => Number(f.dailyGoal)));
    dias.push({
      fecha,
      fechaAnterior,
      semana: reconstructRdvWeek(dia).weekNumber,
      estado: fecha > hoyClave ? "por-venir" : fecha === hoyClave ? "hoy" : actual ? "cerrado" : "sin-captura",
      meta: meta > 0 ? meta : null,
      actual,
      // Lo capturado en Clarvex manda; el RDV solo rellena lo que no existe aquí.
      anterior: cifras(anteriores.get(fechaAnterior)) ?? historico[fechaAnterior] ?? null
    });
  }

  const personas = new Map<string, PersonaComparada>();
  for (const fila of delMes) {
    const persona = personas.get(fila.userId) ?? {
      userId: fila.userId, nombre: firstName(fila.user.name), role: fila.user.role, photoUrl: fila.user.photoUrl, venta: 0, meta: 0, minimo: null
    };
    persona.venta = centavos(persona.venta + Number(fila.dailySales));
    persona.meta = centavos(persona.meta + Number(fila.dailyGoal));
    if (fila.commissionMinimum != null) persona.minimo = centavos((persona.minimo ?? 0) + Number(fila.commissionMinimum));
    personas.set(fila.userId, persona);
  }

  return {
    inicio: clave(desde), fin: clave(hasta), hoy: hoyClave, dias,
    personas: Array.from(personas.values()).sort((a, b) => b.venta - a.venta)
  };
}

/**
 * La venta más baja que paga `objetivo`. No tiene fórmula propia: recorre los
 * niveles de las reglas y comprueba cada candidata con el cálculo aprobado.
 */
export function ventaParaComision({ objetivo, referencia, rules, role }: {
  objetivo: number; referencia: number; rules: CommissionRule[]; role: Role;
}): number | null {
  if (objetivo <= 0 || referencia <= 0) return null;
  const niveles = rules.filter((rule) => rule.active && rule.role === role).sort((a, b) => a.minAchievement - b.minAchievement);
  let menor: number | null = null;
  for (const rule of niveles) {
    const piso = Math.ceil(Math.round(referencia * 100) * rule.minAchievement / 100) / 100;
    const venta = rule.payoutType === "FIXED"
      ? (rulePayout(rule, piso) >= objetivo ? piso : null)
      : rule.commissionPercent > 0 ? Math.max(piso, Math.ceil((objetivo / rule.commissionPercent) * 10_000) / 100) : null;
    if (venta === null) continue;
    // `basis: META` porque la referencia ya viene resuelta: no hay que volver a dividirla.
    const pago = accruedCommission({ sales: venta, goal: referencia, rules, role, basis: "META" });
    // Tocar el nivel siguiente puede salir más barato que seguir en el de abajo.
    if (pago.amount >= objetivo - 0.01 && (menor === null || venta < menor)) menor = venta;
  }
  return menor;
}

/**
 * Meta que falta cargar en los días sin meta.
 *
 * Manda la cifra que haya dado gerencia para ese mes. Sin ella se estima con la
 * venta del año anterior de esos días y la proporción que guardan las metas ya
 * cargadas.
 */
export function metaPendiente(comparativo: Comparativo, dadaPorGerencia: number | null): number {
  const sinMeta = comparativo.dias.filter((dia) => dia.meta === null && dia.estado !== "cerrado");
  if (sinMeta.length === 0) return 0;
  if (dadaPorGerencia !== null) return dadaPorGerencia;
  const conMeta = comparativo.dias.filter((dia) => dia.meta !== null && dia.anterior);
  const base = suma(conMeta, (dia) => dia.anterior!.venta);
  if (base <= 0) return 0;
  const razon = suma(conMeta, (dia) => dia.meta ?? 0) / base;
  return Math.round((suma(sinMeta, (dia) => dia.anterior?.venta ?? 0) * razon) / 1000) * 1000;
}

export type LineaProyectada = {
  userId: string;
  nombre: string;
  role: Role;
  photoUrl: string | null;
  /** Gerencia comisiona sobre la tienda; el asesor, sobre lo suyo. */
  sobreTienda: boolean;
  venta: number;
  peso: number;
  objetivo: number;
  alRitmo: { venta: number; comision: number; nivel: string } | null;
  conObjetivo: { venta: number; comision: number; nivel: string } | null;
  ventaNecesaria: number | null;
};

export type Proyeccion = {
  metaCargada: number;
  metaExtra: number;
  meta: number;
  referencia: number;
  vendido: number;
  /** Venta contra los mismos días cerrados del año anterior: 0.65 = 35 % abajo. */
  ritmo: number | null;
  cierre: number | null;
  diasRestantes: number;
  /** Lo que vendió el año anterior en los días que faltan, hoy incluido. */
  anteriorRestante: number;
  /** Venta de tienda con la que toda la gerencia visible llega a su objetivo. */
  ventaObjetivo: number | null;
  lineas: LineaProyectada[];
};

/**
 * Con qué cierra el mes y qué comisiona cada quien.
 *
 * ⚠️ `gerencia` dice qué personas de gerencia puede ver quien pregunta: cada
 * puesto ve la suya, y solo la cuenta administrativa ve las dos. Lo decide la
 * ruta; aquí a quien no viene en la lista no se le calcula comisión.
 */
export function proyectarMes({ comparativo, metaExtra, objetivoGerencia, objetivoAsesor, gerencia, rules, basis }: {
  comparativo: Comparativo; metaExtra: number; objetivoGerencia: number; objetivoAsesor: number;
  gerencia: PersonaDeGerencia[]; rules: CommissionRule[]; basis: CommissionBasis;
}): Proyeccion {
  const { dias, personas } = comparativo;
  const comparables = dias.filter((dia) => dia.estado === "cerrado" && dia.anterior);
  const base = suma(comparables, (dia) => dia.anterior!.venta);
  const ritmo = base > 0 ? suma(comparables, (dia) => dia.actual!.venta) / base : null;
  const vendido = centavos(suma(dias, (dia) => dia.actual?.venta ?? 0));
  const restantes = dias.filter((dia) => dia.estado === "hoy" || dia.estado === "por-venir");
  const faltaBase = dias.some((dia) => dia.estado !== "cerrado" && !dia.anterior);
  const cierre = ritmo === null || faltaBase ? null : centavos(suma(dias, (dia) => dia.estado === "cerrado"
    ? dia.actual!.venta
    // Hoy cuenta lo que resulte mayor: lo ya vendido o lo que pide el ritmo.
    : Math.max(dia.actual?.venta ?? 0, dia.anterior!.venta * ritmo)));

  const metaCargada = centavos(suma(dias, (dia) => dia.meta ?? 0));
  const meta = centavos(metaCargada + metaExtra);
  const conMinimo = personas.filter((persona) => persona.minimo !== null);
  // Con mínimos sincronizados se estiran en la misma proporción que la meta.
  const minimoDe = (cargado: number | null, metaDe: number) => cargado && metaDe > 0 && metaCargada > 0 ? cargado * (meta / metaCargada) : null;
  const referencia = commissionReference({ goal: meta, minimum: minimoDe(conMinimo.length ? suma(conMinimo, (p) => p.minimo!) : null, metaCargada), basis });

  const necesarias = gerencia.map((persona) => ventaParaComision({ objetivo: objetivoGerencia, referencia, rules, role: persona.role }));
  const ventaObjetivo = necesarias.length && necesarias.every((venta): venta is number => venta !== null) ? Math.max(...necesarias) : null;

  const pagar = (venta: number, ref: number, role: Role) => {
    const pago = accruedCommission({ sales: venta, goal: ref, rules, role, basis: "META" });
    const nivel = pago.payoutType === "FIXED"
      ? formatCommissionLevel({ commissionPercent: 0, payoutType: "FIXED", fixedAmount: pago.fixedAmount })
      : `${pago.percent} %`;
    return { venta: centavos(venta), comision: pago.amount, nivel };
  };

  const porPersona = new Map(personas.map((persona) => [persona.userId, persona]));
  const total = suma(personas, (persona) => persona.venta);
  const peso = (venta: number) => total > 0 ? venta / total : 0;

  const lineasGerencia = gerencia.map((persona, i): LineaProyectada => {
    const propia = porPersona.get(persona.userId)?.venta ?? 0;
    return {
      userId: persona.userId, nombre: firstName(persona.name), role: persona.role, photoUrl: persona.photoUrl,
      sobreTienda: true, venta: propia, peso: peso(propia), objetivo: objetivoGerencia,
      alRitmo: cierre === null ? null : pagar(cierre, referencia, persona.role),
      conObjetivo: ventaObjetivo === null ? null : pagar(ventaObjetivo, referencia, persona.role),
      ventaNecesaria: necesarias[i] ?? null
    };
  });

  const lineasAsesores = personas.filter((persona) => persona.role === "ASESOR").map((persona): LineaProyectada => {
    // La meta por cargar se reparte como la ya cargada.
    const metaPropia = metaCargada > 0 ? persona.meta * (meta / metaCargada) : 0;
    const ref = commissionReference({ goal: metaPropia, minimum: minimoDe(persona.minimo, persona.meta), basis });
    const p = peso(persona.venta);
    return {
      userId: persona.userId, nombre: persona.nombre, role: persona.role, photoUrl: persona.photoUrl,
      sobreTienda: false, venta: persona.venta, peso: p, objetivo: objetivoAsesor,
      alRitmo: cierre === null ? null : pagar(cierre * p, ref, persona.role),
      conObjetivo: ventaObjetivo === null ? null : pagar(ventaObjetivo * p, ref, persona.role),
      ventaNecesaria: ventaParaComision({ objetivo: objetivoAsesor, referencia: ref, rules, role: persona.role })
    };
  });

  return {
    metaCargada, metaExtra, meta, referencia, vendido, ritmo, cierre,
    diasRestantes: restantes.length,
    anteriorRestante: centavos(suma(restantes, (dia) => dia.anterior?.venta ?? 0)),
    ventaObjetivo,
    lineas: [...lineasGerencia, ...lineasAsesores]
  };
}

export type PersonaDeGerencia = { userId: string; name: string; role: Role; photoUrl: string | null };

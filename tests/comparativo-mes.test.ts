import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { leerHistorico } from "../lib/comparativo-historico";
import {
  construirComparativo, metaPendiente, proyectarMes, ventaParaComision, ventanasDelComparativo,
  type FilaComparativo, type Historico
} from "../lib/comparativo-mes";
import type { CommissionRule, Role } from "../lib/types";

const dia = (clave: string) => new Date(`${clave}T00:00:00.000Z`);
const fila = (userId: string, role: Role, fecha: string, venta: number, meta: number, extra: Partial<FilaComparativo> = {}): FilaComparativo => ({
  userId, date: dia(fecha), dailySales: venta, dailyGoal: meta, transactions: venta ? 2 : 0, pieces: venta ? 4 : 0, traffic: venta ? 100 : null,
  user: { name: `${userId.toUpperCase()} DEMO`, role, photoUrl: null }, ...extra
});
const niveles: Array<[Role, number, number, number]> = [["GERENTE", 1.25, 1.56, 1.87], ["SUBGERENTE", 0.93, 1.16, 1.39], ["ASESOR", 1.53, 1.91, 2.29]];
const rules: CommissionRule[] = niveles.flatMap(([role, ...tasas]) => tasas.map((commissionPercent, i) => ({
  id: `${role}${i}`, storeId: "t", role, minSales: 0, maxSales: null, commissionPercent, active: true,
  minAchievement: [0, 100, 115][i]!, maxAchievement: [99.99, 114.99, null][i]!
})));
/** Todos los días espejo de diciembre de 2026 con la misma venta. */
const parejo = (venta: number): Historico => Object.fromEntries(Array.from({ length: 35 }, (_, i) => [
  new Date(dia("2025-11-30").getTime() + i * 86_400_000).toISOString().slice(0, 10), { venta, meta: venta, tickets: 1, piezas: 1, trafico: 10 }
]));

test("diciembre retail se compara con los mismos días de la semana", () => {
  const v = ventanasDelComparativo(dia("2026-12-31"));
  assert.deepEqual([v.actual.desde, v.actual.hasta, v.anterior.desde, v.anterior.hasta].map((d) => d.toISOString().slice(0, 10)),
    ["2026-11-29", "2027-01-02", "2025-11-30", "2026-01-03"]);
  assert.equal(v.actual.desde.getUTCDay(), v.anterior.desde.getUTCDay());
});

test("el histórico se lee del servidor, y sin archivo o dañado no tumba la pantalla", async () => {
  const carpeta = await mkdtemp(path.join(tmpdir(), "comparativo-"));
  const dias = parejo(100);
  await writeFile(path.join(carpeta, "tienda-1.json"), JSON.stringify({ metaPendiente: { "2026-11-29": 5000 }, dias }));
  await writeFile(path.join(carpeta, "tienda-2.json"), JSON.stringify({ dias: { "2025-11-30": { venta: "mucho" } } }));
  assert.deepEqual(await leerHistorico("tienda-1", carpeta), { metaPendiente: { "2026-11-29": 5000 }, dias });
  const vacio = { metaPendiente: {}, dias: {} };
  assert.deepEqual(await leerHistorico("tienda-2", carpeta), vacio);
  assert.deepEqual(await leerHistorico("tienda-3", carpeta), vacio);
  assert.deepEqual(await leerHistorico("../tienda-1", path.join(carpeta, "x")), vacio);
});

test("hoy va aparte, la pura meta no es captura y el tráfico no se duplica", () => {
  const c = construirComparativo({
    hoy: dia("2026-12-02"), historico: parejo(100), filasAnterior: [],
    filas: [
      fila("ana", "ASESOR", "2026-11-29", 60, 50), fila("luz", "GERENTE", "2026-11-29", 40, 50),
      fila("ana", "ASESOR", "2026-12-01", 0, 80), fila("ana", "ASESOR", "2026-12-02", 30, 90), fila("ana", "ASESOR", "2026-12-03", 0, 70)
    ]
  });
  assert.deepEqual(c.dias.slice(0, 5).map((d) => d.estado), ["cerrado", "sin-captura", "sin-captura", "hoy", "por-venir"]);
  assert.deepEqual(c.dias[0]!.actual, { venta: 100, meta: 100, tickets: 4, piezas: 8, trafico: 100 });
  assert.equal(c.dias[1]!.meta, null);
  assert.equal(c.dias[2]!.actual, null);
  assert.equal(c.dias[4]!.meta, 70);
  assert.deepEqual([c.dias[0]!.semana, c.dias.at(-1)!.semana], [48, 52]);
});

test("una devolución deja el día en negativo y sigue siendo captura", () => {
  const c = construirComparativo({ hoy: dia("2026-12-02"), historico: {}, filasAnterior: [], filas: [fila("ana", "ASESOR", "2026-11-29", -50, 10)] });
  assert.equal(c.dias[0]!.estado, "cerrado");
  assert.equal(c.dias[0]!.actual!.venta, -50);
});

test("lo capturado en Clarvex el año anterior manda sobre el RDV", () => {
  const c = construirComparativo({ hoy: dia("2026-12-02"), historico: parejo(100), filas: [], filasAnterior: [fila("ana", "ASESOR", "2025-11-30", 777, 1)] });
  assert.equal(c.dias[0]!.anterior!.venta, 777);
  assert.equal(c.dias[1]!.anterior!.venta, 100);
});

test("la venta para un objetivo respeta el nivel que de verdad se alcanza", () => {
  const venta = (objetivo: number, referencia: number, role: Role = "SUBGERENTE") => ventaParaComision({ objetivo, referencia, rules, role });
  assert.equal(venta(930, 200_000), 100_000);
  // Con 0.93 % haría falta pasar el mínimo; al tocarlo ya paga 1.16 %.
  assert.equal(venta(930, 90_000), 90_000);
  assert.equal(venta(0, 100), null);
  const fijas = rules.map((r) => ({ ...r, payoutType: "FIXED" as const, fixedAmount: r.minAchievement * 100 }));
  assert.equal(ventaParaComision({ objetivo: 11_000, referencia: 1000, rules: fijas, role: "ASESOR" }), 1150);
  assert.equal(ventaParaComision({ objetivo: 50_000, referencia: 1000, rules: fijas, role: "ASESOR" }), null);
});

const mes = () => construirComparativo({
  hoy: dia("2026-12-01"), historico: parejo(1000), filasAnterior: [],
  filas: [
    fila("ana", "ASESOR", "2026-11-29", 300, 600), fila("luz", "GERENTE", "2026-11-29", 200, 400),
    fila("ana", "ASESOR", "2026-11-30", 300, 600), fila("luz", "GERENTE", "2026-11-30", 200, 400),
    fila("ana", "ASESOR", "2026-12-01", 900, 1000)
  ]
});
const luz = { userId: "luz", name: "LUZ DEMO", role: "GERENTE" as Role, photoUrl: null };

test("el cierre proyecta el ritmo y hoy cuenta lo ya vendido si va por encima", () => {
  const p = proyectarMes({ comparativo: mes(), metaExtra: 37_000, objetivoGerencia: 100, objetivoAsesor: 100, gerencia: [luz], rules, basis: "MINIMO" });
  assert.equal(p.ritmo, 0.5);
  assert.equal(p.vendido, 1900);
  assert.equal(p.cierre, 1000 + 900 + 32 * 500);
  assert.equal(p.diasRestantes, 33);
  assert.equal(p.meta, 40_000);
  assert.equal(p.referencia, 34_782.61);
  const [gerente, asesora] = p.lineas;
  assert.equal(gerente!.alRitmo!.comision, 223.75);
  assert.equal(gerente!.sobreTienda, true);
  assert.equal(asesora!.sobreTienda, false);
  assert.equal(asesora!.peso, 1500 / 1900);
});

test("sin permiso no sale ninguna comisión de gerencia", () => {
  const p = proyectarMes({ comparativo: mes(), metaExtra: 0, objetivoGerencia: 100, objetivoAsesor: 100, gerencia: [], rules, basis: "MINIMO" });
  assert.deepEqual(p.lineas.map((l) => l.role), ["ASESOR"]);
  assert.equal(p.ventaObjetivo, null);
});

test("sin año anterior no inventa un cierre", () => {
  const c = construirComparativo({ hoy: dia("2026-12-01"), historico: {}, filasAnterior: [], filas: [fila("ana", "ASESOR", "2026-11-29", 300, 600)] });
  const p = proyectarMes({ comparativo: c, metaExtra: 0, objetivoGerencia: 100, objetivoAsesor: 100, gerencia: [luz], rules, basis: "MINIMO" });
  assert.equal(p.ritmo, null);
  assert.equal(p.cierre, null);
  assert.equal(p.lineas[0]!.alRitmo, null);
});

test("la meta por cargar usa la cifra de gerencia y se apaga cuando ya están todas", () => {
  const c = mes();
  assert.equal(metaPendiente(c, 5000), 5000);
  // Sin cifra: 32 días × 1000 × (3000 de meta ÷ 3000 del año anterior).
  assert.equal(metaPendiente(c, null), 32_000);
  assert.equal(metaPendiente({ ...c, dias: c.dias.map((d) => ({ ...d, meta: 1 })) }, 5000), 0);
});

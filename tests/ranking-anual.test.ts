import assert from "node:assert/strict";
import test from "node:test";
import { construirRankingAnual, type FilaRanking } from "../lib/ranking-anual";

const dia = (clave: string) => new Date(`${clave}T00:00:00.000Z`);
const fila = (userId: string, fecha: string, venta: number, meta: number, extra: Partial<FilaRanking> = {}): FilaRanking => ({
  userId, date: dia(fecha), dailySales: venta, dailyGoal: meta, transactions: venta ? 1 : 0, pieces: venta ? 2 : 0, conversion: null, traffic: 100,
  grossSales: null, discountAmount: null, discountLimit: null, commissionAmount: 0, commissionPercent: 0,
  user: { name: userId === "a" ? "ANA DEMO" : "LUIS DEMO", role: userId === "a" ? "ASESOR" : "GERENTE", photoUrl: null }, ...extra
});

test("corta en el último día capturado y no suma las metas por venir", () => {
  const r = construirRankingAnual({
    anio: 2026, hoy: dia("2026-12-18"), horarios: [],
    filas: [fila("a", "2026-12-15", 500, 1000), fila("a", "2026-12-16", 0, 900, { traffic: null }), fila("a", "2026-12-19", 0, 5000)]
  })!;
  assert.equal(r.hasta, "2026-12-15");
  assert.equal(r.meses[0]!.tienda.meta, 1000);
  assert.equal(r.meses[0]!.cerrado, false);
});

test("el día de hoy espera a mañana: su venta todavía va a medias", () => {
  const r = construirRankingAnual({
    anio: 2026, hoy: dia("2026-12-17"), horarios: [],
    filas: [fila("a", "2026-12-16", 500, 1000), fila("a", "2026-12-17", 10, 9000)]
  })!;
  assert.equal(r.hasta, "2026-12-16");
});

test("el tráfico de cada quien es el de sus días laborados, con horario o con meta", () => {
  const filas = [
    // Enero, sin horarios: cuenta el día con meta aunque no haya vendido.
    fila("a", "2026-01-05", 300, 100), fila("a", "2026-01-06", 0, 100), fila("a", "2026-01-07", 0, 0), fila("b", "2026-01-07", 50, 40),
    // Junio, con horario: manda el horario aunque tenga meta.
    fila("a", "2026-06-01", 300, 100), fila("a", "2026-06-02", 10, 100)
  ];
  const horarios = [
    { userId: "a", date: dia("2026-06-01"), status: "WORKING" as const, statusRaw: null },
    { userId: "a", date: dia("2026-06-02"), status: "OFF" as const, statusRaw: null }
  ];
  const r = construirRankingAnual({ anio: 2026, hoy: dia("2026-12-01"), filas, horarios })!;
  const [enero, junio] = r.meses;
  const ana = (mes: typeof enero) => mes!.personas.find((p) => p.userId === "a")!;
  assert.deepEqual([ana(enero).dias, ana(enero).trafico], [2, 200]);
  assert.deepEqual([ana(junio).dias, ana(junio).trafico], [1, 100]);
  assert.equal(enero!.tienda.trafico, 300);
  assert.equal(enero!.cerrado, true);
  assert.deepEqual(r.personas.map((p) => [p.nombre, p.gerencia]), [["Ana", false], ["Luis", true]]);
});

test("sin ventas no hay ranking", () => {
  assert.equal(construirRankingAnual({ anio: 2026, hoy: dia("2026-12-01"), filas: [fila("a", "2026-01-05", 0, 100)], horarios: [] }), null);
});

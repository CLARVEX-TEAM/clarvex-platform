import assert from "node:assert/strict";
import test from "node:test";
import { anioDelWrapped, comisionesVisibles, construirWrapped, mesRetail, resumirComisiones, wrappedVisible, type FilaVenta } from "../lib/wrapped";

const dia = (f: string) => new Date(`${f}T00:00:00.000Z`);
const HOY = dia("2026-12-16");
const fila = (userId: string, fecha: string, venta: number, meta = 1000, extra: Partial<FilaVenta> = {}): FilaVenta => ({
  userId, date: dia(fecha), dailySales: venta, dailyGoal: meta, transactions: venta ? 2 : 0, pieces: venta ? 3 : 0, conversion: null,
  traffic: null, grossSales: null, discountAmount: null, discountLimit: null, commissionAmount: 0, commissionPercent: 0,
  user: { name: userId, role: "ASESOR", photoUrl: null }, ...extra
});
const tramo = (userId: string, desde: string, dias: number, venta: number, meta = 1000) =>
  Array.from({ length: dias }, (_, i) => fila(userId, new Date(dia(desde).getTime() + i * 86_400_000).toISOString().slice(0, 10), venta, meta));
const armar = (o: Partial<Parameters<typeof construirWrapped>[0]>) =>
  construirWrapped({ anio: 2026, hoy: HOY, userId: "a", nombre: "Ana", propias: [], equipo: [], asistencia: [], ...o });

test("el 30 de agosto ya es septiembre retail, y en enero se cuenta el año que cerró", () => {
  assert.equal(mesRetail(dia("2026-08-30")).mes, 8);
  assert.equal(mesRetail(dia("2027-01-02")).anio, 2026);
  assert.equal(anioDelWrapped(HOY), 2026);
  assert.equal(anioDelWrapped(dia("2027-01-15")), 2026);
  assert.equal(anioDelWrapped(dia("2027-02-15")), 2027);
});

test("sin ventas no hay Wrapped, aunque estén sembradas las metas", () => {
  assert.equal(armar({}), null);
  assert.equal(armar({ propias: tramo("a", "2026-07-01", 20, 0) }), null);
});

test("sin 2025 no hay comparación, y se dice desde cuándo se cuenta", () => {
  const w = armar({ propias: [...tramo("a", "2026-06-10", 15, 100), ...tramo("a", "2026-07-10", 15, 300), fila("a", "2026-12-20", 0)] })!;
  assert.equal(w.comparacion, null);
  assert.equal(w.parcial, true);
  assert.equal(w.desde, "2026-06-10");
  assert.deepEqual(w.venta, { total: 6000, dias: 30, piezas: 90, tickets: 60 });
  assert.deepEqual(w.mejorMes, { mes: 6, venta: 4500 });
});

test("solo se comparan meses completos que existen en los dos años", () => {
  const w = armar({ propias: [
    ...tramo("a", "2025-07-06", 15, 100), ...tramo("a", "2026-07-06", 15, 120), // julio: sí
    ...tramo("a", "2025-08-05", 5, 100), ...tramo("a", "2026-08-05", 15, 900),  // 2025 a medias: no
    ...tramo("a", "2025-12-01", 15, 100), ...tramo("a", "2026-12-01", 15, 900)  // diciembre sin cerrar: no
  ] })!;
  assert.deepEqual(w.comparacion, { actual: 1800, anterior: 1500, cambio: 20, meses: [6] });
});

test("una devolución resta y un día duplicado no se suma dos veces", () => {
  const duplicada = fila("a", "2026-07-06", 500, 1000, { date: new Date("2026-07-06T12:00:00.000Z") });
  const w = armar({ propias: [fila("a", "2026-07-06", 500), duplicada, fila("a", "2026-07-07", -200)] })!;
  assert.equal(w.venta.total, 300);
  assert.equal(w.venta.dias, 2);
});

test("el lugar va por venta total, no por avance contra la meta, y no filtra a los compañeros", () => {
  const propias = tramo("a", "2026-07-01", 25, 900, 1000);
  const equipo = [...propias, ...tramo("b", "2026-07-01", 25, 1500, 3000), ...tramo("nueva", "2026-12-10", 5, 9000, 1000)];
  const w = armar({ propias, equipo })!;
  assert.deepEqual(w.lugar, { puesto: 2, de: 2 }, "90 % de su meta, pero vendió menos");
  assert.doesNotMatch(JSON.stringify(w), /nueva|"b"|1500|37500/);
  assert.equal(armar({ propias, equipo: propias })!.lugar, null);
});

test("la racha la rompe el retardo y la falta, no el descanso", () => {
  const propias = tramo("a", "2026-07-01", 25, 900);
  const estados = ["ON_TIME", "ON_TIME", "REST", "ON_TIME", "LATE", "ON_TIME", "ON_TIME", "ABSENT", "ON_TIME", "VACATION", "EXCUSED", "ON_TIME", "ON_TIME"] as const;
  const asistencia = estados.map((status, i) => ({ date: dia(`2026-07-${String(i + 1).padStart(2, "0")}`), status, minutesLate: status === "LATE" ? 20 : 0 }));
  assert.deepEqual(armar({ propias, asistencia })!.asistencia, { jornadas: 10, puntuales: 9, puntualidad: 90, racha: 4, desde: "2026-07-01" });
  assert.equal(armar({ propias, asistencia: asistencia.slice(0, 5) })!.asistencia, null);
});

test("las comisiones suman los meses pagados, y sin ninguno no hay pantalla", () => {
  assert.equal(resumirComisiones([]), null);
  assert.equal(resumirComisiones([{ mes: 5, monto: 0 }]), null);
  assert.deepEqual(resumirComisiones([{ mes: 7, monto: 200.1 }, { mes: 5, monto: 100.2 }, { mes: 6, monto: 0 }]), {
    total: 300.3, meses: [{ mes: 5, monto: 100.2 }, { mes: 7, monto: 200.1 }], mejor: { mes: 7, monto: 200.1 }
  });
});

test("cerrado al equipo hasta abrirlo a propósito", () => {
  const antes = process.env.WRAPPED_ABIERTO;
  delete process.env.WRAPPED_ABIERTO;
  assert.equal(wrappedVisible({}), false);
  assert.equal(wrappedVisible({ platformAdmin: true }), true);
  process.env.WRAPPED_ABIERTO = "1";
  assert.equal(wrappedVisible({}), true);
  if (antes === undefined) delete process.env.WRAPPED_ABIERTO; else process.env.WRAPPED_ABIERTO = antes;
});

test("las comisiones se abren por número de empleado, completo, o para todos", () => {
  const antes = process.env.WRAPPED_COMISIONES;
  const ve = (valor: string | undefined, employeeNumber: string) => {
    if (valor === undefined) delete process.env.WRAPPED_COMISIONES; else process.env.WRAPPED_COMISIONES = valor;
    return comisionesVisibles({ employeeNumber });
  };
  assert.equal(ve(undefined, "500"), false);
  assert.equal(ve("", ""), false);
  assert.equal(ve("500, 600", "600"), true);
  assert.equal(ve("500,600", "50"), false);
  assert.equal(ve("1", "700"), true);
  ve(antes, "");
});

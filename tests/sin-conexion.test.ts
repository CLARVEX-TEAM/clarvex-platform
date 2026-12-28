import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import test from "node:test";
import { jornadaDeHoy } from "@/lib/jornada-guardada";
import { consultasDePestanas, consultasParaGuardar, pantallasParaGuardar } from "@/lib/rutas-sin-conexion";

const sw = readFileSync("public/sw.js", "utf8");
const copia = {
  date: "2026-12-27", user: { id: "1" },
  shift: { status: "WORKING", start: "10:30", end: "21:00", zone: "Piso", summary: "10:30–21:00" },
  uniform: { top: "Negro", bottom: "Mezclilla", note: "x" },
  manana: {
    diaSemana: 1, turno: { status: "WORKING", start: "12:00", end: "21:00" }, uniforme: { top: "Blanco", bottom: "Mezclilla" },
    siguientes: [{ fecha: "2026-12-29", turno: { status: "OFF", start: null, end: null } }, { fecha: "2026-12-30", turno: null }]
  },
  attendance: { status: "ON_TIME" }, performance: { captured: true, sales: 9000, goal: 10000, progress: 90, transactions: 4, pieces: 8 },
  tienda: { venta: 1 }, metaTienda: 5, origenVenta: "POS", plan: { id: 1 }
};

test("sin señal, la jornada del mismo día queda intacta", () => {
  assert.equal(jornadaDeHoy(copia, "2026-12-27"), copia);
});

test("al otro día no se enseña la venta de ayer como «venta de hoy» y el turno es el que toca", () => {
  const hoy = jornadaDeHoy(copia, "2026-12-28");
  assert.equal(hoy.shift?.start, "12:00");
  assert.equal(hoy.uniform?.top, "Blanco");
  assert.deepEqual(hoy.performance, { captured: false, sales: 0, goal: 0, progress: 0, transactions: 0, pieces: 0 });
  assert.equal(hoy.attendance, null);
  assert.equal(hoy.plan, null);
  assert.equal(hoy.manana?.turno?.status, "OFF");
  assert.equal(hoy.manana?.diaSemana, 2);
  assert.deepEqual(hoy.manana?.siguientes?.map((dia) => dia.fecha), ["2026-12-30"]);
});

test("más allá de lo guardado no se inventa turno", () => {
  assert.equal(jornadaDeHoy(copia, "2027-01-03").shift, null);
});

test("toda consulta que se adelanta está en la lista del service worker, y toda pantalla existe", () => {
  const lista = sw.slice(sw.indexOf("const CONSULTAS"), sw.indexOf("]);", sw.indexOf("const CONSULTAS")));
  for (const ruta of consultasParaGuardar({ id: "1", kpis: true }, new Date(2026, 11, 28))) {
    assert.ok(lista.includes(`"${ruta.split("?")[0]}"`), `${ruta} no se guardaría`);
  }
  for (const quien of [{ role: "ASESOR" }, { role: "GERENTE" }, { role: "REGIONAL" }, { role: "ASESOR", checklistOnly: true }]) {
    const { portada, rutas } = pantallasParaGuardar(quien as Parameters<typeof pantallasParaGuardar>[0], true);
    assert.ok(rutas.includes(portada));
    for (const ruta of rutas) assert.ok(existsSync(`app${ruta}/page.tsx`), ruta);
  }
});

test("de los periodos de KPIs salen Por día, Histórico y un recibo por mes, sin repetir", () => {
  const meses = [{ start: "2026-11-29" }, { start: "2026-11-01" }];
  assert.deepEqual(consultasDePestanas([
    { startDate: "2026-12-27", endDate: "2027-01-02", availableRetailMonths: meses },
    { startDate: "2026-11-29", endDate: "2027-01-02", availableRetailMonths: meses },
    {}
  ]), {
    siempre: ["/api/kpis/dias?start=2026-12-27&end=2027-01-02", "/api/kpis/dias?start=2026-11-29&end=2027-01-02", "/api/kpis/history?weeks=12"],
    meses: ["/api/kpis?period=month&date=2026-11-29", "/api/kpis?period=month&date=2026-11-01"]
  });
});

test("el celular de la tienda solo guarda lo suyo y no adelanta datos de nadie", () => {
  const { rutas } = pantallasParaGuardar({ role: "ASESOR", checklistOnly: true } as Parameters<typeof pantallasParaGuardar>[0], true);
  assert.equal(rutas.filter((ruta) => ruta !== "/login").length, 1);
});

test("lo que decide o caduca nunca se guarda", () => {
  const lista = sw.slice(sw.indexOf("const CONSULTAS"), sw.indexOf("]);", sw.indexOf("const CONSULTAS")));
  for (const prohibida of ["/api/auth", "/api/version", "/api/health", "/api/credencial", "/api/admin", "/api/app/", "/api/demo"]) {
    assert.ok(!lista.includes(prohibida), prohibida);
  }
  const copias = readFileSync("lib/copias-locales.ts", "utf8");
  for (const nombre of [/"(clarvex-datos-v\d+)"/, /"(clarvex-fotos-v\d+)"/]) {
    assert.ok(sw.match(nombre));
    assert.equal(copias.match(nombre)?.[1], sw.match(nombre)?.[1]);
  }
});

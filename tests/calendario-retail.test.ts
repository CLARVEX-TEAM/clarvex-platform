import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { inicioDelAnioRetail, semanaDeCaptura, semanaPorNumero, semanaRetail } from "../lib/calendario-retail";
import { retailMonthBoundsFor } from "../lib/report-deadlines";

const dia = (clave: string) => new Date(`${clave}T00:00:00.000Z`);
const clave = (fecha: Date) => fecha.toISOString().slice(0, 10);

/** Semanas de cada mes, contadas recorriendo el año entero. */
function semanasPorMes(anio: number) {
  const meses = Array.from({ length: 12 }, () => 0);
  for (let d = inicioDelAnioRetail(anio); semanaRetail(d).anio === anio; d = new Date(d.getTime() + 7 * 86_400_000)) meses[semanaRetail(d).mes] += 1;
  return meses;
}

test("los meses salen como en el Concentrado de la tienda, 2023 a 2026", () => {
  const normal = [4, 4, 5, 4, 4, 5, 4, 4, 5, 4, 4, 5];
  assert.deepEqual(semanasPorMes(2023), normal);
  assert.deepEqual(semanasPorMes(2024), [5, 4, 5, 4, 4, 5, 4, 4, 5, 4, 4, 5]);
  assert.deepEqual(semanasPorMes(2025), normal);
  assert.deepEqual(semanasPorMes(2026), normal);
  assert.deepEqual(semanasPorMes(2027), normal);
});

test("en enero de 2027 la semana vuelve a ser la 1", () => {
  assert.equal(semanaRetail(dia("2026-12-26")).numero, 51);
  assert.deepEqual([semanaRetail(dia("2027-01-02")).numero, semanaRetail(dia("2027-01-02")).anio], [52, 2026]);
  assert.deepEqual([semanaRetail(dia("2027-01-03")).numero, semanaRetail(dia("2027-01-03")).anio], [1, 2027]);
  assert.equal(semanaRetail(dia("2027-12-26")).numero, 52);
});

test("marzo y diciembre de 2027 llevan sus cinco semanas", () => {
  const limites = (fecha: string) => { const m = retailMonthBoundsFor(dia(fecha)); return [clave(m.start), clave(m.end)]; };
  assert.deepEqual(limites("2027-02-15"), ["2027-01-31", "2027-02-27"]);
  assert.deepEqual(limites("2027-03-15"), ["2027-02-28", "2027-04-03"]);
  assert.deepEqual(limites("2027-12-15"), ["2027-11-28", "2028-01-01"]);
});

test("cada día de 2023 a 2035 cae en una sola semana y los meses se tocan sin huecos", () => {
  let anterior = semanaRetail(dia("2023-01-01"));
  for (let t = dia("2023-01-02").getTime(); t <= dia("2035-12-31").getTime(); t += 86_400_000) {
    const semana = semanaRetail(new Date(t));
    if (new Date(t).getUTCDay() === 0) {
      const mismoAnio = semana.anio === anterior.anio;
      assert.equal(semana.numero, mismoAnio ? anterior.numero + 1 : 1, clave(new Date(t)));
      assert.ok(mismoAnio ? semana.mes - anterior.mes <= 1 && semana.mes >= anterior.mes : semana.mes === 0 && anterior.mes === 11, clave(new Date(t)));
    } else assert.equal(semana.inicio.getTime(), anterior.inicio.getTime());
    // El 15 siempre está dentro de su propio mes: de eso dependen el ranking y la asistencia.
    if (new Date(t).getUTCDate() === 15) assert.equal(semana.mes, new Date(t).getUTCMonth(), clave(new Date(t)));
    anterior = semana;
  }
});

test("un número suelto se toma de la semana más cercana, no de otro año", () => {
  assert.equal(clave(semanaPorNumero(1, dia("2027-01-05"))!.inicio), "2027-01-03");
  // Cuota Justa trabaja por adelantado: el 31 de diciembre, la 1 es la que viene.
  assert.equal(clave(semanaPorNumero(1, dia("2026-12-31"))!.inicio), "2027-01-03");
  assert.equal(clave(semanaPorNumero(51, dia("2027-01-05"))!.inicio), "2026-12-20");
});

test("la fecha manda sobre el número, y si no concuerdan no se adivina", () => {
  const hoy = dia("2027-01-12");
  assert.equal(clave(semanaDeCaptura({ weekNumber: 2, weekStart: "2027-01-12" }, hoy)!.inicio), "2027-01-10");
  assert.equal(clave(semanaDeCaptura({ weekNumber: 1, weekStart: "2026-01-06" }, hoy)!.inicio), "2026-01-04");
  assert.equal(semanaDeCaptura({ weekNumber: 1, weekStart: "2027-01-12" }, hoy), null);
});

test("nadie vuelve a buscar KPIs por número de semana ni a calcular la ISO por su cuenta", () => {
  const culpables: string[] = [];
  const recorrer = (carpeta: string) => {
    for (const nombre of readdirSync(carpeta)) {
      const ruta = path.join(carpeta, nombre);
      if (statSync(ruta).isDirectory()) { if (nombre !== "generated") recorrer(ruta); continue; }
      if (!/\.tsx?$/.test(nombre)) continue;
      const texto = readFileSync(ruta, "utf8");
      if (/where:\s*\{[^}]*\bweekNumber(?!\s*:\s*(?:null|\{\s*not:\s*null))\s*[:,}]/.test(texto) || /isoWeekNumber/.test(texto)) culpables.push(ruta);
    }
  };
  recorrer("lib");
  recorrer("app");
  assert.deepEqual(culpables, [], "El número de semana se repite cada año: usa el rango de fechas de lib/calendario-retail.");
});

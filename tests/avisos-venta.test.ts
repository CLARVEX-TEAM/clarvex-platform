import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { conAvisosDeVenta, excluidosDeAvisosDeVenta } from "../lib/avisos-venta";

test("sin la variable no se excluye a nadie", () => {
  assert.deepEqual(excluidosDeAvisosDeVenta({}), []);
  assert.deepEqual(conAvisosDeVenta({}), {});
});

test("acepta varios números con espacios y comas sobrantes", () => {
  assert.deepEqual(excluidosDeAvisosDeVenta({ AVISOS_VENTA_EXCLUIR: " 135611, ,999 " }), ["135611", "999"]);
  assert.deepEqual(conAvisosDeVenta({ AVISOS_VENTA_EXCLUIR: "135611" }), { employeeNumber: { notIn: ["135611"] } });
});

/*
 * Todo aviso de VENTA a la persona pasa por el filtro; los horarios NO, porque
 * esos sí le tocan. Falla nombrando el aviso que se lo salte.
 */
test("los siete avisos de venta respetan la exclusión y los horarios no", () => {
  for (const cron of ["daily-summary", "morning-summary", "midday-alert", "goal-celebration", "weekly-summary"]) {
    const source = readFileSync(resolve(process.cwd(), `app/api/cron/${cron}/route.ts`), "utf8");
    assert.match(source, /ADVISOR_WHERE, \.\.\.conAvisosDeVenta\(\)/, cron);
  }
  const semanal = readFileSync(resolve(process.cwd(), "lib/whatsapp-semanal.ts"), "utf8");
  const tramo = (desde: string, hasta: string) => semanal.slice(semanal.indexOf(desde), semanal.indexOf(hasta));
  assert.match(tramo("export async function metasDeLaSemana", "// ── Cierre"), /personasDe\(storeId, true\)/, "metas de la semana");
  assert.match(tramo("export async function cierreDeLaSemana", "export async function horariosDeLaSemana"), /personasDe\(storeId, true\)/, "cierre de la semana");
  assert.match(semanal.slice(semanal.indexOf("export async function horariosDeLaSemana")), /personasDe\(storeId\),/, "horarios");
});

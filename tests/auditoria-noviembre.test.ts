import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { msHastaSiguienteDia } from "../lib/use-cambio-de-dia";
import { leerJson, mensajeDeFallo, sinConexion } from "../lib/respuesta-api";

/*
 * Lo que dejó la auditoría del 15 de noviembre de 2026 (ver AUDIT.md).
 */

test("el día cambia a medianoche de la TIENDA, no de UTC", () => {
  // 23:59:30 en México (UTC-6) = 05:59:30 UTC del día siguiente.
  const casi = new Date("2026-11-16T05:59:30.000Z");
  const ms = msHastaSiguienteDia(casi);
  assert.ok(ms > 30_000 && ms <= 31_000, `faltaban ~30 s y dio ${ms} ms`);

  // A las 18:00 de México ya es el día siguiente en UTC; aquí faltan 6 h.
  const tarde = new Date("2026-11-16T00:00:00.000Z");
  const horas = msHastaSiguienteDia(tarde) / 3_600_000;
  assert.ok(horas > 5.99 && horas < 6.01, `a las 18:00 faltan 6 h y dio ${horas}`);
});

test("un 502 en HTML no se le enseña a nadie como error técnico", async () => {
  const html = new Response("<html>Bad Gateway</html>", { status: 502 });
  const datos = await leerJson(html);
  assert.deepEqual(datos, {});
  const mensaje = mensajeDeFallo(html, datos, "No se guardó el marbete.");
  assert.doesNotMatch(mensaje, /Unexpected token|<html/);
  assert.match(mensaje, /servidor/);
});

test("el motivo del servidor manda sobre el genérico", async () => {
  const r = new Response(JSON.stringify({ error: "Ese marbete no es de dama." }), { status: 400 });
  assert.equal(mensajeDeFallo(r, await leerJson(r), "No se guardó."), "Ese marbete no es de dama.");
  assert.match(sinConexion("No se guardó."), /conexión/);
});

test("ninguna escritura del conteo diario queda sin try/finally", () => {
  // ⚠️ Sin `finally`, un fetch sin señal dejaba `busy` en true y TODOS los
  // botones desactivados para siempre, sin mensaje.
  const fuente = readFileSync("components/conteos/ConteoDiario.tsx", "utf8");
  const sueltos = fuente.match(/await fetch\("\/api\/conteos\/diario"/g) ?? [];
  assert.equal(sueltos.length, 1, "las escrituras deben pasar todas por `escribir()`");
  assert.match(fuente, /finally \{\s*setBusy\(false\);/);
});

test("el checklist y el conteo diario se enteran del cambio de día", () => {
  for (const archivo of ["app/checklist/page.tsx", "components/conteos/ConteoDiario.tsx"]) {
    assert.match(readFileSync(archivo, "utf8"), /useCambioDeDia\(/, `${archivo} no escucha el cambio de día`);
  }
});

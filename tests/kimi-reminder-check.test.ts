import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { requireCron } from "../lib/cron-auth";

// Ejecuta el handler y su autorización reales. Un acceso al resto de las
// dependencias antes del 401 hace fallar la prueba sin inicializar Prisma ni WhatsApp.
const source = readFileSync("app/api/kimi/reminder-check/route.ts", "utf8");
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText;
const route = {} as typeof import("../app/api/kimi/reminder-check/route");
vm.runInNewContext(code, {
  exports: route,
  require: (id: string) => id === "@/lib/cron-auth" ? { requireCron } : new Proxy({}, {
    get() { throw new Error("La ruta accedió a " + id + " antes de autorizar."); }
  })
});

for (const [title, secret, authorization] of [
  ["sin Authorization devuelve 401", "secreto-de-prueba", undefined],
  ["con un secreto distinto devuelve 401", "secreto-de-prueba", "Bearer otro-secreto"],
  ["sin CRON_SECRET configurado devuelve 401", undefined, "Bearer cualquier-cosa"]
] as const) {
  test(title, async (t) => {
    const original = process.env.CRON_SECRET;
    t.after(() => {
      if (original === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = original;
    });
    if (secret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = secret;
    const headers = new Headers();
    if (authorization) headers.set("Authorization", authorization);
    const response = await route.POST(new Request("http://localhost/api/kimi/reminder-check?type=task", {
      method: "POST", headers
    }));
    assert.equal(response.status, 401);
  });
}

test("el descanso se lee por fecha, nunca por día de la semana", async () => {
  // Un OFF de otra semana en el mismo día dejaba sin aviso a quien hoy sí trabaja.
  const { readFileSync } = await import("node:fs");
  const fuente = readFileSync("app/api/kimi/reminder-check/route.ts", "utf8");
  assert.match(fuente, /s\.date = \$\{today\}/);
  assert.doesNotMatch(fuente, /s\.day =/);
  assert.doesNotMatch(fuente, /schedule\.findMany/);
});

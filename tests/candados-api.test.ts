import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { candadoDeSesionEnApi } from "@/lib/candados-api";

const KIOSKO = { checklistOnly: true };
const DEMO = { demo: true };
const GERENTE = {};

test("el kiosko solo llega al checklist y a lo suyo", () => {
  for (const [ruta, metodo] of [
    ["/api/checklist", "POST"],
    ["/api/checklist/scan", "POST"],
    ["/api/auth/session", "DELETE"],
    ["/api/app/version", "GET"],
    ["/api/app/native/my-day", "GET"],
    ["/api/push/device", "POST"],
    ["/api/attendance-axo", "POST"]
  ]) {
    assert.equal(candadoDeSesionEnApi(KIOSKO, ruta, metodo), null, `${metodo} ${ruta}`);
  }
  // Las rutas que se abrieron a Retool el 27 nov 2026 siguen cerradas para él.
  for (const [ruta, metodo] of [
    ["/api/announcements", "POST"],
    ["/api/kudos", "POST"],
    ["/api/comments", "POST"],
    ["/api/conteos", "GET"],
    ["/api/profile", "PUT"],
    ["/api/attendance", "POST"],
    ["/api/app/version", "POST"]
  ]) {
    assert.equal(candadoDeSesionEnApi(KIOSKO, ruta, metodo), "kiosko", `${metodo} ${ruta}`);
  }
});

test("la demo lee pero no escribe", () => {
  assert.equal(candadoDeSesionEnApi(DEMO, "/api/announcements", "GET"), null);
  assert.equal(candadoDeSesionEnApi(DEMO, "/api/auth/session", "DELETE"), null);
  for (const metodo of ["POST", "PUT", "PATCH", "DELETE"]) {
    assert.equal(candadoDeSesionEnApi(DEMO, "/api/announcements", metodo), "demo", metodo);
  }
  assert.equal(candadoDeSesionEnApi(DEMO, "/api/ai/announcements-gen", "POST"), "demo");
});

test("una sesión normal no se toca", () => {
  assert.equal(candadoDeSesionEnApi(GERENTE, "/api/announcements", "POST"), null);
  assert.equal(candadoDeSesionEnApi(GERENTE, "/api/conteos/abc/capture", "POST"), null);
});

test("el middleware aplica los candados también a las rutas de captura con sesión", () => {
  const fuente = readFileSync(join(__dirname, "..", "middleware.ts"), "utf8");
  // Si alguien vuelve a dejar pasar las rutas públicas sin excepción, esto falla.
  assert.match(fuente, /isPublicApi\(pathname\) && !capturaConSesion\) return NextResponse\.next\(\)/);
  assert.match(fuente, /candadoDeSesionEnApi\(session, pathname, request\.method\)/);
  assert.doesNotMatch(fuente, /if \(isPublicApi\(pathname\)\) return NextResponse\.next\(\);/);
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { clasificarDispositivo, dispositivoPermitido, RUTA_SOLO_MOVIL } from "../lib/dispositivo";

// Agentes reales de los aparatos que importan.
const UA = {
  apk: "Mozilla/5.0 (Linux; Android 14; Pixel 10 Pro XL Build/AP3A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 ClarvexApp/1.8",
  apkVieja: "Mozilla/5.0 (Linux; Android 13; SM-A145M; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36 ClarvexApp/1.3",
  android: "Mozilla/5.0 (Linux; Android 14; SM-A155M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  tabletaAndroid: "Mozilla/5.0 (Linux; Android 14; SM-X210) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  ipadViejo: "Mozilla/5.0 (iPad; CPU OS 15_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6 Mobile/15E148 Safari/604.1",
  ipadOS: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
  windows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
};

test("la APK pasa por su prefijo, sin importar la versión", () => {
  assert.equal(clasificarDispositivo(UA.apk), "app");
  assert.equal(clasificarDispositivo(UA.apkVieja), "app");
});

test("los teléfonos pasan; tabletas y computadoras no", () => {
  assert.equal(clasificarDispositivo(UA.android), "movil");
  assert.equal(clasificarDispositivo(UA.iphone), "movil");
  assert.equal(clasificarDispositivo(UA.tabletaAndroid), "tableta");
  assert.equal(clasificarDispositivo(UA.ipadViejo), "tableta");
  // iPadOS se presenta como Mac: cae en escritorio, que también se bloquea.
  assert.equal(clasificarDispositivo(UA.ipadOS), "escritorio");
  assert.equal(clasificarDispositivo(UA.windows), "escritorio");
  assert.equal(clasificarDispositivo(UA.mac), "escritorio");
  assert.equal(clasificarDispositivo(""), "escritorio");
  assert.equal(clasificarDispositivo(null), "escritorio");
});

test("la pista de Chrome «es teléfono» cuenta como móvil", () => {
  assert.equal(clasificarDispositivo(UA.windows, "?1"), "movil");
  assert.equal(clasificarDispositivo(UA.windows, "?0"), "escritorio");
});

test("solo administración y la demo entran desde computadora o tableta", () => {
  for (const d of ["escritorio", "tableta"] as const) {
    assert.equal(dispositivoPermitido(d, null), false);
    assert.equal(dispositivoPermitido(d, { platformAdmin: false }), false);
    assert.equal(dispositivoPermitido(d, { platformAdmin: true }), true);
    assert.equal(dispositivoPermitido(d, { demo: true }), true);
  }
  assert.equal(dispositivoPermitido("movil", null), true);
  assert.equal(dispositivoPermitido("app", { platformAdmin: false }), true);
});

test("el middleware solo filtra PÁGINAS: las APIs, Retool y los crons no pasan por la regla", () => {
  const source = readFileSync(resolve(process.cwd(), "middleware.ts"), "utf8");
  const api = source.indexOf('if (pathname.startsWith("/api/")) {', source.indexOf("export async function middleware"));
  const gate = source.indexOf("clasificarDispositivo(");
  assert.ok(api > 0 && gate > api, "la regla va DESPUÉS de devolver las APIs");
  // /login queda abierto para que administración pueda entrar desde la computadora.
  assert.ok(source.includes("dispositivoPermitido("));
  // La página de aviso no está en el matcher: no hay bucle de redirecciones.
  const matcher = source.slice(source.indexOf("export const config"));
  assert.ok(!matcher.includes(RUTA_SOLO_MOVIL));
  assert.ok(!matcher.includes('"/v/'), "la verificación pública de la credencial sigue sin middleware");
});

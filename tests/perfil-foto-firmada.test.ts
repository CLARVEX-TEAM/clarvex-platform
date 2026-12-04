import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";

// Clarvex One (Retool) pinta la foto de quien entra en su riel lateral. La foto
// vive en R2 privado: el perfil la manda firmada, nunca la llave cruda.
test("GET /api/profile manda la foto firmada y no la ruta de R2", () => {
  const source = readFileSync(resolve(process.cwd(), "app/api/profile/route.ts"), "utf8");
  const get = source.slice(source.indexOf("export async function GET"), source.indexOf("export async function", source.indexOf("export async function GET") + 10));
  assert.ok(get.includes("photoUrl: true"));
  assert.ok(get.includes("await signR2Url(user?.photoUrl)"));
  assert.ok(get.includes("photoUrl })"));
  assert.ok(!get.includes("photoUrl: user"), "no se devuelve la llave sin firmar");
});

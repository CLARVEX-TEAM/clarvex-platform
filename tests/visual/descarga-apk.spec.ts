import { expect, test } from "@playwright/test";
import { SignJWT } from "jose";

// Contra el servidor construido, no contra el handler: quien quitaba el tamaño
// era Next al enviar la respuesta, y una prueba del handler habría pasado.
const firmar = (version: number) =>
  new SignJWT({ v: version })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject("prueba")
    .setAudience("clarvex:apk")
    .setExpirationTime("5m")
    .sign(new TextEncoder().encode(process.env.AUTH_SECRET ?? "playwright-secret-de-32-caracteres-min"));

for (const codificacion of ["identity", "gzip", "br"]) {
  test(`la descarga de la app dice cuánto pesa (${codificacion})`, async ({ request }) => {
    const respuesta = await request.get(`/api/app/apk?t=${await firmar(7)}`, {
      headers: { "Accept-Encoding": codificacion }
    });
    expect(respuesta.status()).toBe(200);
    // `Actualizador.java` se niega a descargar sin este dato.
    expect(respuesta.headers()["content-length"]).toBe("4096");
    expect(respuesta.headers()["content-encoding"]).toBeUndefined();
    expect((await respuesta.body()).length).toBe(4096);
  });
}

test("sin enlace válido no se entrega la app", async ({ request }) => {
  expect((await request.get("/api/app/apk")).status()).toBe(401);
  expect((await request.get("/api/app/apk?t=falso")).status()).toBe(401);
  expect((await request.get(`/api/app/apk?t=${await firmar(6)}`)).status()).toBe(409);
});

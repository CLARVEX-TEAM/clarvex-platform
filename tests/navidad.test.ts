import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { cuentaAnioNuevo, hastaMedianoche, temporada, saludoDeTemporada, TEMPORADAS_DEL_ANIO } from "../lib/navidad";

test("Noche de tienda comienza y termina en la medianoche de Monterrey", () => {
  for (const [instante, valor] of [
    ["2026-12-01T05:59:59Z", ""], ["2026-12-01T06:00:00Z", "diciembre"],
    ["2026-12-24T06:00:00Z", "navidad"], ["2026-12-26T05:59:59Z", "navidad"],
    ["2026-12-26T06:00:00Z", "cuenta"], ["2026-12-31T05:59:59Z", "cuenta"],
    ["2026-12-31T06:00:00Z", "fin"], ["2027-01-01T05:59:59Z", "fin"],
    ["2027-01-01T06:00:00Z", "enero"], ["2027-01-06T05:59:59Z", "enero"],
    ["2027-01-06T06:00:00Z", ""], ["2027-07-15T06:00:00Z", ""]
  ]) assert.equal(temporada(new Date(instante)), valor, instante);
});

test("El saludo solo usa el primer nombre y se retira al terminar las fiestas", () => {
  assert.equal(saludoDeTemporada("navidad", "  Alex Rivera"), "¡Feliz Navidad, Alex!");
  assert.equal(saludoDeTemporada("enero"), "¡Feliz Año Nuevo!");
  assert.equal(saludoDeTemporada("", "Alex"), "");
});

test("El cronómetro llega a cero a la medianoche de Monterrey, no a la de otro huso", () => {
  const en = (iso: string) => cuentaAnioNuevo(Date.parse(iso));
  assert.deepEqual(en("2026-12-26T06:00:00Z"), { anio: 2027, dias: 6, horas: 0, minutos: 0, segundos: 0 });
  assert.deepEqual(en("2026-12-31T06:00:00Z"), { anio: 2027, dias: 1, horas: 0, minutos: 0, segundos: 0 });
  // A las 18:00 del 31 en UTC ya casi es 2027; en la tienda faltan seis horas más.
  assert.deepEqual(en("2027-01-01T00:00:00Z"), { anio: 2027, dias: 0, horas: 6, minutos: 0, segundos: 0 });
  assert.deepEqual(en("2027-01-01T05:59:59Z"), { anio: 2027, dias: 0, horas: 0, minutos: 0, segundos: 1 });
  assert.equal(en("2027-12-28T18:00:00Z").anio, 2028);
});

test("El cambio de día se programa para la medianoche de la tienda", () => {
  assert.equal(hastaMedianoche(Date.parse("2027-01-01T05:59:59Z")), 1000);
  assert.equal(hastaMedianoche(Date.parse("2027-01-01T06:00:00Z")), 86_400_000);
});

test("Cada temporada entra y sale en la medianoche de Monterrey, con días normales en medio", () => {
  for (const [instante, valor] of [
    ["2027-02-07T05:59:59Z", ""], ["2027-02-07T06:00:00Z", "amor"], ["2027-02-15T05:59:59Z", "amor"], ["2027-02-15T06:00:00Z", ""],
    ["2027-03-20T06:00:00Z", "primavera"], ["2027-04-05T06:00:00Z", ""],
    ["2027-05-04T06:00:00Z", "mama"], ["2027-05-11T05:59:59Z", "mama"], ["2027-05-11T06:00:00Z", ""],
    ["2027-06-21T06:00:00Z", "verano"], ["2027-07-12T06:00:00Z", ""],
    ["2027-08-14T06:00:00Z", "clases"], ["2027-09-01T05:59:59Z", "clases"], ["2027-09-01T06:00:00Z", "patria"],
    ["2027-09-17T05:59:59Z", "patria"], ["2027-09-17T06:00:00Z", ""],
    ["2027-10-25T06:00:00Z", "muertos"], ["2027-11-03T05:59:59Z", "muertos"], ["2027-11-03T06:00:00Z", ""]
  ]) assert.equal(temporada(new Date(instante)), valor, instante);
});

test("El Buen Fin se mueve cada año con el puente de noviembre", () => {
  // Oficiales: 15-18 de 2024, 13-17 de 2025 y 13-17 de 2026. El tema los cubre completos.
  for (const [desde, hasta] of [["2024-11-15", "2024-11-18"], ["2025-11-13", "2025-11-17"], ["2026-11-13", "2026-11-17"]])
    for (const dia of [desde, hasta]) assert.equal(temporada(new Date(dia + "T18:00:00Z")), "buenfin", dia);
  assert.equal(temporada(new Date("2027-11-07T18:00:00Z")), "");
  assert.equal(temporada(new Date("2027-11-08T18:00:00Z")), "buenfin");
  assert.equal(temporada(new Date("2027-11-17T18:00:00Z")), "");
});

test("El mero día cambia el saludo y a las madres se les felicita sin nombre", () => {
  const en = (dia: string) => {
    const ahora = new Date(dia + "T18:00:00Z");
    return saludoDeTemporada(temporada(ahora), "Alex Rivera", ahora);
  };
  assert.equal(en("2027-02-10"), "¡Ya viene San Valentín, Alex!");
  assert.equal(en("2027-02-14"), "¡Feliz San Valentín, Alex!");
  assert.equal(en("2027-05-10"), "¡Feliz Día de las Madres!");
  assert.equal(en("2027-11-02"), "¡Feliz Día de Muertos, Alex!");
  assert.equal(en("2027-09-15"), "¡Viva México, Alex!");
  assert.equal(en("2027-10-10"), "");
});

test("Ninguna temporada se queda sin colores ni sin dibujos", () => {
  const css = readFileSync("app/temporadas.css", "utf8");
  for (const nombre of [...TEMPORADAS_DEL_ANIO.map(t => t[0]), "buenfin"]) {
    assert.ok(css.includes(`[data-noche-tienda="${nombre}"]`) && css.includes(`[data-temporada="${nombre}"]`), nombre);
    const dibujos = [...css.matchAll(new RegExp(`/branding/temporadas/([a-z]+-${nombre}\\.svg)`, "g"))].map(m => m[1]);
    assert.equal(new Set(dibujos).size, 6, nombre);
    for (const d of dibujos) assert.ok(existsSync("public/branding/temporadas/" + d), d);
  }
});

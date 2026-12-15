import assert from "node:assert/strict";
import test from "node:test";
import { horarioDelDia, tiendasParaAviso } from "../lib/horario-especial";
import { minutosDeRitmo, ritmoEsperado } from "../lib/venta-ritmo";
import { resolveMonterreyDate } from "../lib/cron-time";

const tienda = "clarvex-demo-store";
const SOLO = { id: tienda };
const DEMAS = { id: { not: tienda } };
type Aviso = Parameters<typeof tiendasParaAviso>[0];

/** `local` es la hora de Monterrey a la que corre el cron. */
const corrida = (aviso: Aviso, local: string) => {
  const ahora = new Date(`${local}:02-06:00`);
  return tiendasParaAviso(aviso, resolveMonterreyDate(ahora), ahora);
};

const cierres = [
  ["plaza", "21:05", "22:05"],
  ["diario", "21:30", "22:30"],
  ["desempeno", "21:45", "22:45"],
  ["semanal", "22:00", "23:00"]
] as const;

for (const [aviso, habitual, especial] of cierres) {
  test(`${aviso}: cerrando a las 22:00 sale una hora después y solo cambia San Agustín`, () => {
    for (const dia of ["2026-11-13", "2026-11-17", "2026-12-11", "2026-12-23"]) {
      assert.deepEqual(corrida(aviso, `${dia}T${habitual}`), DEMAS, dia);
      assert.deepEqual(corrida(aviso, `${dia}T${especial}`), SOLO, dia);
    }
    for (const dia of ["2026-11-12", "2026-11-18", "2026-12-10", "2026-12-25", "2026-12-26", "2026-12-30", "2027-01-01", "2027-01-02"]) {
      assert.equal(corrida(aviso, `${dia}T${habitual}`), undefined, dia);
    }
  });
}

test("el 24 y el 31 el cierre se adelanta, y la corrida de siempre queda de respaldo", () => {
  for (const [aviso, dia24, dia31, habitual] of [["diario", "20:30", "18:30", "21:30"], ["desempeno", "20:45", "18:45", "21:45"]] as const) {
    assert.deepEqual(corrida(aviso, `2026-12-24T${dia24}`), SOLO);
    assert.deepEqual(corrida(aviso, `2026-12-31T${dia31}`), SOLO);
    assert.equal(corrida(aviso, `2026-12-24T${habitual}`), undefined);
    assert.equal(corrida(aviso, `2026-12-31T${habitual}`), undefined);
  }
});

test("el arranque del día espera a las 12 el 25 de diciembre y el 1 de enero", () => {
  for (const dia of ["2026-12-25", "2027-01-01"]) {
    assert.deepEqual(corrida("arranque", `${dia}T10:30`), DEMAS);
    assert.deepEqual(corrida("arranque", `${dia}T12:00`), SOLO);
  }
  for (const dia of ["2026-12-15", "2026-12-24", "2026-12-26", "2026-12-31"]) {
    assert.equal(corrida("arranque", `${dia}T10:30`), undefined, dia);
  }
});

test("el ritmo del panel llega al 100 % a la hora de cierre de cada día", () => {
  const ritmo = (dia: string, minutos: number) => ritmoEsperado(minutosDeRitmo(minutos, horarioDelDia(dia)));
  for (const [dia, cierre] of [["2026-12-10", 21], ["2026-12-15", 22], ["2026-12-24", 20], ["2026-12-31", 18], ["2027-01-01", 21]] as const) {
    assert.equal(ritmo(dia, cierre * 60), 1, dia);
    assert.ok(ritmo(dia, cierre * 60 - 30) < 1, dia);
  }
  // Un día normal da exactamente lo mismo que antes.
  for (let m = 9 * 60; m <= 23 * 60; m += 15) assert.equal(ritmo("2026-12-10", m), ritmoEsperado(m));
});

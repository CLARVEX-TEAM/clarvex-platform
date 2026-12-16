import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { horariosDelEquipo, horasAmPm } from "@/lib/whatsapp-mensajes";
import { tarjetaEquipo, turnoDe } from "@/lib/whatsapp-tarjeta";

const d = (n: number) => new Date(Date.UTC(2026, 11, 13 + n));
const turno = (inicio: string | null, fin: string | null, status = "WORKING") => ({ fecha: d(0), status, inicio, fin });

test("las horas de los avisos salen con am y pm", () => {
  assert.equal(horasAmPm("09:30 – 20:00"), "9:30 am – 8:00 pm");
  assert.equal(horasAmPm("12:00 – 00:15"), "12:00 pm – 12:15 am");
  assert.equal(horasAmPm("miércoles, 16 dic · Descanso → 11:30 – 22:00"), "miércoles, 16 dic · Descanso → 11:30 am – 10:00 pm");
  assert.equal(horasAmPm("9:30 am"), "9:30 am");
  assert.equal(horasAmPm("—"), "—");
});

test("el mensaje del grupo nombra los cambios y no hace una lista interminable", () => {
  const semana = { inicio: d(0), fin: d(6) };
  const nueva = horariosDelEquipo({ ...semana, cambios: null });
  assert.match(nueva, /Horarios de la semana · 13 al 19 de diciembre/);
  assert.match(nueva, /@todos/);
  const muchos = horariosDelEquipo({ ...semana, cambios: Array.from({ length: 11 }, (_, i) => `cambio ${i}`) });
  assert.match(muchos, /Se actualizaron los horarios/);
  assert.match(muchos, /cambio 7\nY 3 más/);
  assert.ok(!muchos.includes("cambio 8"));
});

test("abre y cierra se deciden con los turnos de ese día, en temporada o fuera de ella", () => {
  const abre = turno("09:30", "20:00"), medio = turno("12:00", "21:00"), cierra = turno("11:30", "22:00"), todo = turno("09:30", "22:00");
  const dia = [abre, medio, cierra, turno(null, null, "OFF"), turno("06:00", "23:00", "INVENTORY")];
  assert.deepEqual(dia.map((x) => turnoDe(x, dia)), ["abre", "medio", "cierra", "libre", "conteo"]);
  assert.equal(turnoDe(todo, [...dia, todo]), "todo");
  assert.equal(turnoDe(turno("10:30", "21:00"), [turno("10:30", "21:00")]), "todo");
  assert.equal(turnoDe(turno(null, null), dia), "medio");
});

test("la tabla del equipo se dibuja como PNG", async () => {
  const dias = Array.from({ length: 7 }, (_, i) => ({ ...turno("10:30", "21:00"), fecha: d(i) }));
  const png = await tarjetaEquipo({ tienda: "Tienda", inicio: d(0), fin: d(6), personas: [{ nombre: "ALGUIEN", role: "ASESOR", dias }] });
  assert.equal(png.subarray(1, 4).toString(), "PNG");
});

test("el cron solo reparte lo publicado", () => {
  const cron = fs.readFileSync("app/api/cron/wa-horarios-semana/route.ts", "utf8");
  assert.match(cron, /ALERTA_PUBLICADO/);
  assert.match(cron, /huellaDe\(suPublicacion\) !== h\.huella/);
  assert.ok(!cron.includes("ESPERA_MS"), "ya no se avisa por tiempo transcurrido");
});

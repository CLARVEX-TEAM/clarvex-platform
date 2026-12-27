import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { TarjetaDelMes } from "../components/my-day/TuMes";
import { accruedCommission } from "../lib/commission";
import { resumirMes } from "../lib/mes-en-curso";
import { COOKIE_INSTALADA } from "../lib/portada";
import { avisosVigentes, finDeVigencia } from "../lib/promociones-vigentes";
import type { Role } from "../lib/types";

const reglas = ([["ASESOR", 1.53, 1.91, 2.29], ["SUBGERENTE", 0.93, 1.16, 1.39]] as const).flatMap(([role, a, b, c]) =>
  ([[0, 99.99, a], [100, 114.99, b], [115, null, c]] as const).map(([min, max, pct], i) => ({
    id: `${role}${i}`, storeId: "t", role: role as Role, minSales: 0, maxSales: null, minAchievement: min, maxAchievement: max,
    commissionPercent: pct, active: true, payoutType: "PERCENT" as const, fixedAmount: null, fixedAmountHigh: null
  })));
const fila = (role: Role, sales: number, goal: number) => ({ userId: "u", userName: "Alex", role, sales, goal, commissionMinimum: null });
const reporte = (cambios: object = {}) => ({
  store: null, own: fila("ASESOR", 717_547.64, 1_016_292.43), commissionRules: reglas, commissionBasis: "MINIMO",
  startDate: "2026-11-29", endDate: "2027-01-02", retailMonthLabel: "Diciembre 2026", ...cambios
}) as unknown as Parameters<typeof resumirMes>[0];

test("Tu mes enseña la MISMA comisión que KPIs y cuánto falta para subir", () => {
  const mes = resumirMes(reporte(), "ASESOR", "2026-12-27")!;
  const kpis = accruedCommission({ sales: 717_547.64, goal: 1_016_292.43, minimum: null, rules: reglas, role: "ASESOR", basis: "MINIMO" });
  assert.equal(mes.alcance, "propio");
  assert.ok(Math.abs(mes.comision!.monto - kpis.amount) < 0.01);
  // Vender justo lo que dice la tarjeta paga justo lo que promete la tarjeta.
  const alSubir = accruedCommission({ sales: 717_547.64 + mes.comision!.siguiente!.venta, goal: 1_016_292.43, minimum: null, rules: reglas, role: "ASESOR", basis: "MINIMO" });
  assert.equal(alSubir.percent, 1.91);
  assert.ok(Math.abs(alSubir.amount - mes.comision!.siguiente!.monto) < 0.02);
});

test("gerencia ve la tienda; nadie ve un mes que no es el de hoy", () => {
  const tienda = resumirMes(reporte({ store: fila("ASESOR", 2_521_501.67, 3_775_527.77) }), "SUBGERENTE", "2026-12-27")!;
  assert.equal(tienda.alcance, "tienda");
  assert.equal(tienda.comision!.porcentaje, 0.93);
  // Un asesor nunca recibe la venta de la tienda, aunque viniera en el reporte.
  assert.equal(resumirMes(reporte({ store: fila("ASESOR", 2_521_501.67, 1) }), "ASESOR", "2026-12-27")!.venta, 717_547.64);
  assert.equal(resumirMes(reporte(), "ASESOR", "2027-01-03"), null);
  assert.equal(resumirMes(reporte({ own: null }), "ASESOR", "2026-12-27"), null);
});

test("la tarjeta no inventa comisión ni porcentaje cuando falta la meta", () => {
  const pintar = (mes: object) => renderToStaticMarkup(createElement(TarjetaDelMes, { mes: { ...resumirMes(reporte(), "ASESOR", "2026-12-27")!, ...mes } }));
  assert.match(pintar({}), /Tu mes[\s\S]*70 %[\s\S]*Tu comisión va en[\s\S]*sábado 2 de enero/);
  const sinMeta = pintar({ meta: 0, comision: null });
  assert.match(sinMeta, /todavía no está cargada/);
  assert.doesNotMatch(sinMeta, /comisión| %/i);
  assert.match(pintar({ comision: { monto: 1, porcentaje: 2.29, siguiente: null } }), /nivel más alto/);
});

test("la vigencia se lee de los textos reales del corporativo", () => {
  const casos: [string, string, string | null][] = [
    ["Descuento adicional del 10% – Vigencia 10 al 20 de diciembre", "2026-12-11", "2026-12-20"],
    ["“Vigencia del 07 al 09 de Diciembre”\n750300002175", "2026-12-07", "2026-12-09"],
    ["Vigencia del lunes 07 al domingo 13 de Diciembre del 2026.\n¡Flash Sale!", "2026-12-07", "2026-12-13"],
    ["Vigencia del 30 al 3 de Diciembre\n\n60% SPRING", "2026-12-02", "2026-12-03"],
    ["Vigencia: Del 01 al 10 de septiembre 2026", "2026-09-01", "2026-09-10"],
    ["Vigencia del 26 de diciembre al 5 de enero", "2026-12-26", "2027-01-05"],
    ["Válido hasta el miércoles 30 de dic", "2026-12-26", "2026-12-30"],
    ["Del 1 al 5 de enero y del 8 al 12 de enero", "2027-01-01", "2027-01-12"],
    ["Hasta 60% + 15% Adicional en 2 piezas o más, antes de las 12", "2026-12-04", null],
    ["El 20% pasaría a un 30%. A partir de hoy 19 de noviembre", "2026-11-19", null],
    ["hasta el 31 de febrero", "2026-02-01", null]
  ];
  for (const [texto, publicado, esperado] of casos) assert.equal(finDeVigencia(texto, publicado), esperado, texto);
});

test("solo se ofrece lo vigente, primero lo que falta leer", () => {
  const aviso = (id: string, body: string, date: string, read = false) => ({ id, title: id, body, date: `${date}T18:00:00.000Z`, read });
  const ids = avisosVigentes([
    aviso("leida-vigente", "del 20 al 31 de diciembre", "2026-12-20", true),
    aviso("vencida", "del 10 al 26 de diciembre", "2026-12-25"),
    aviso("ultimo-dia", "del 20 al 27 de diciembre", "2026-12-20"),
    aviso("sin-fecha", "Ahora es el 15 adicional", "2026-12-24"),
    aviso("sin-fecha-leida", "Gracias equipo", "2026-12-24", true),
    aviso("sin-fecha-vieja", "Ahora es el 15 adicional", "2026-12-10")
  ], "2026-12-27").map((a) => a.id);
  assert.deepEqual(ids, ["ultimo-dia", "sin-fecha", "leida-vigente"]);
});

test("el servidor abre directo Mi día en la app, y respeta a los demás", async () => {
  process.env.AUTH_SECRET ||= "secreto-de-prueba-con-mas-de-32-caracteres";
  const { middleware } = await import("../middleware");
  const { createSessionToken, SESSION_COOKIE } = await import("../lib/session-token");
  const CHROME = "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36";
  const APK = `${CHROME} ClarvexApp/1.11`;
  const PC = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140 Safari/537.36";
  const destino = async (ruta: string, ua: string, quien: object = {}, instalada = false) => {
    const token = await createSessionToken({ id: "u", storeId: "t", role: "ASESOR", name: "Alex", employeeNumber: "1", platformAdmin: false, sessionVersion: 0, ...quien } as Parameters<typeof createSessionToken>[0]);
    const respuesta = await middleware(new NextRequest(`https://team.clarvex.tech${ruta}`, {
      headers: { "user-agent": ua, cookie: `${SESSION_COOKIE}=${token}${instalada ? `; ${COOKIE_INSTALADA}=1` : ""}` }
    }));
    const a = respuesta.headers.get("location");
    return a ? new URL(a).pathname : "pasa";
  };
  for (const ruta of ["/", "/login", "/advisor"]) assert.equal(await destino(ruta, APK), "/mi-dia", ruta);
  assert.equal(await destino("/", CHROME, {}, true), "/mi-dia");
  assert.equal(await destino("/manager", APK, { role: "GERENTE" }), "/mi-dia");
  assert.equal(await destino("/mi-dia", APK), "pasa");
  // Pestaña del navegador, computadora de administración, regional y kiosko: como siempre.
  assert.equal(await destino("/", CHROME), "/advisor");
  assert.equal(await destino("/advisor", CHROME), "pasa");
  assert.equal(await destino("/", PC, { role: "SUBGERENTE", platformAdmin: true }, true), "/manager");
  assert.equal(await destino("/", APK, { role: "REGIONAL" }), "/regional");
  assert.equal(await destino("/", APK, { checklistOnly: true }), "/checklist");
});

/**
 * Aplica en Clarvex la venta del día leída de Power BI (informe «CSL»).
 *
 * Uso (servidor):
 *   cd /home/ubuntu/clarvex/actual && node --env-file=.env --import tsx scripts/ventas-powerbi.ts /tmp/ventas-powerbi.json
 *
 * ⚠️ `--env-file` no es opcional: Prisma 7 ya no lee el `.env` solo y sin él
 * la conexión falla con «client password must be a string».
 *
 * Lo llama la rutina de OpenBot cada media hora. El JSON lo arma OpenBot; la
 * llave de captura nunca sale del servidor porque esto escribe directo con la
 * misma función que usa la captura de KPIs.
 *
 * Imprime una línea JSON con lo que hizo y sale con 0. Sale con 1 solo si la
 * lectura no se pudo aplicar —JSON roto, fecha fuera de rango, error al
 * guardar—: OpenBot lo reporta y no reintenta.
 *
 * Las reglas de negocio viven en `lib/ventas-powerbi.ts`.
 */
import { readFileSync } from "node:fs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { captureKpis } from "@/lib/kpi-capture";
import { PERSON_WHERE } from "@/lib/store-people";
import { resolveMonterreyDate } from "@/lib/cron-time";
import { horaPowerBi, marcaDeDatos } from "@/lib/origen-venta";
import { decidirSobreCorte, planPowerBi } from "@/lib/ventas-powerbi";

const valor = z.union([z.string().max(40), z.number()]);
const esquema = z.object({
  storeId: z.string().min(1).max(64),
  date: z.iso.date(),
  traffic: valor.nullish(),
  // Lo que Power BI dice de sus datos («21/12/26 20:05»), tal cual. Opcional.
  dataUpdated: z.string().max(120).nullish(),
  rows: z.array(z.object({
    employee: z.string().max(120),
    sales: valor,
    transaction: valor,
    quantity: valor
  })).max(60)
});

function salir(codigo: number, datos: Record<string, unknown>): never {
  console.log(JSON.stringify(datos));
  process.exit(codigo);
}

async function main() {
  const ruta = process.argv[2];
  if (!ruta) salir(1, { ok: false, error: "Falta la ruta del JSON." });

  const parsed = esquema.safeParse(JSON.parse(readFileSync(ruta, "utf8")));
  if (!parsed.success) salir(1, { ok: false, error: "JSON inválido.", detalle: parsed.error.issues.slice(0, 5) });
  const lectura = parsed.data;

  // Solo hoy, y ayer para la lectura que cae pasada la medianoche. Power BI
  // en «Natural» enseña cualquier día: sin este freno, un filtro mal puesto
  // reescribiría un día viejo con otro.
  const hoy = resolveMonterreyDate();
  const ayer = resolveMonterreyDate(new Date(hoy.utcDate.getTime() + 12 * 3600_000 - 24 * 3600_000)).dateKey;
  if (lectura.date !== hoy.dateKey && lectura.date !== ayer) {
    salir(1, { ok: false, error: `Fecha ${lectura.date} fuera de rango; solo hoy (${hoy.dateKey}) o ayer.` });
  }

  const tienda = await prisma.store.findUnique({ where: { id: lectura.storeId }, select: { id: true } });
  if (!tienda) salir(1, { ok: false, error: "Tienda inexistente." });

  const fecha = new Date(`${lectura.date}T00:00:00.000Z`);
  // El último corte del día, si lo hay. Power BI solo escribe encima si su
  // venta lo supera (ver `decidirSobreCorte`).
  const corte = await prisma.posCorte.findFirst({
    where: { storeId: lectura.storeId, date: fecha },
    orderBy: { revision: "desc" },
    select: { sinIva: true }
  });

  const people = await prisma.user.findMany({
    where: { storeId: lectura.storeId, ...PERSON_WHERE },
    select: { id: true, name: true, employeeNumber: true }
  });
  const filas = await prisma.kpi.findMany({
    where: { storeId: lectura.storeId, date: fecha, userId: { in: people.map((p) => p.id) } },
    select: { userId: true, dailyGoal: true, dailySales: true }
  });
  const numeroDe = new Map(people.map((p) => [p.id, p.employeeNumber]));
  const metas = new Map(filas.map((f) => [numeroDe.get(f.userId)!, Number(f.dailyGoal)]));

  const plan = planPowerBi(lectura, people, metas);
  if (corte) {
    const actuales = new Map(filas.map((f) => [numeroDe.get(f.userId)!, Number(f.dailySales)]));
    const decision = decidirSobreCorte(plan.entries, Number(corte.sinIva), actuales);
    if (!decision.aplicar) salir(0, { ok: true, omitido: decision.motivo });
    plan.entries = decision.entries;
    if (decision.conservadas.length) {
      plan.avisos.push(`Se conservó lo del corte para ${decision.conservadas.length} persona(s) que Power BI traía por debajo.`);
    }
  }
  if (plan.entries.length === 0 && plan.traffic.length === 0) {
    salir(0, { ok: true, guardadas: 0, avisos: plan.avisos });
  }

  const resultado = await captureKpis(lectura.storeId, plan.entries, plan.traffic);
  if (!resultado.ok) salir(1, { ok: false, error: resultado.errors.join(" "), avisos: plan.avisos });

  const venta = plan.entries.reduce((suma, e) => suma + Number(e.dailySales ?? 0), 0);
  const datosEn = horaPowerBi(lectura.dataUpdated, new Date());
  await prisma.auditLog.create({
    data: {
      storeId: lectura.storeId,
      actorName: "Power BI (OpenBot)",
      action: "kpi.powerbi",
      entity: "Kpi",
      entityId: lectura.date,
      detail: `${plan.entries.length} personas · venta ${venta.toFixed(2)}` + (plan.avisos.length ? ` · ${plan.avisos.join(" ")}` : "") + marcaDeDatos(datosEn)
    }
  });

  salir(resultado.result.errors.length ? 1 : 0, {
    ok: resultado.result.errors.length === 0,
    fecha: lectura.date,
    guardadas: plan.entries.length,
    venta,
    trafico: plan.traffic[0]?.value ?? null,
    datosEn: datosEn?.toISOString() ?? null,
    avisos: plan.avisos,
    errores: resultado.result.errors
  });
}

main().catch((error) => salir(1, { ok: false, error: error instanceof Error ? error.message : String(error) }));

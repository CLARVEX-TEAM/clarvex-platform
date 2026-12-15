/**
 * Manda a cada asesor de la tienda el mensaje de disculpa y el pedido de
 * feedback (`lib/feedback-equipo.ts`), en privado por WhatsApp.
 *
 * Uso, en la release activa del servidor:
 *   pnpm exec tsx --env-file=.env scripts/pedir-feedback-equipo.ts            # solo enseña a quién
 *   pnpm exec tsx --env-file=.env scripts/pedir-feedback-equipo.ts --enviar   # manda
 *
 * Con `--recordatorio` manda el recordatorio y vuelve a abrir la ventana de 3
 * días. Solo a quien labora hoy: quien descansa queda para otra corrida. Con
 * `--nota=<userId>:<texto>` se le añade un renglón a esa persona.
 *
 * ⚠️ Se anota el pedido SOLO si WhatsApp lo aceptó: con el pedido anotado, lo
 * que la persona escriba los 3 días siguientes deja de ir al bot. Anotarlo sin
 * haberle llegado el mensaje le quitaría el bot sin que supiera por qué.
 *
 * No repite: quien ya tiene un pedido abierto se salta.
 */
import { prisma } from "@/lib/prisma";
import { ADVISOR_WHERE } from "@/lib/store-people";
import { enviarAvisoPorWhatsApp } from "@/lib/whatsapp-aviso";
import { laboranHoy } from "@/lib/whatsapp-canal";
import { ALERTA_PEDIDO, VENTANA_FEEDBACK_MS, textoPedido, textoRecordatorio } from "@/lib/feedback-equipo";

const STORE_ID = process.env.KIMI_STORE_ID ?? "clarvex-demo-store";
const PAUSA_MS = 4000;

async function main() {
  const enviar = process.argv.includes("--enviar");
  const recordatorio = process.argv.includes("--recordatorio");
  const prefijo = recordatorio ? "feedback-recordatorio-" : "feedback-";
  const notas = new Map(
    process.argv.filter((a) => a.startsWith("--nota=")).map((a) => {
      const valor = a.slice("--nota=".length);
      const corte = valor.indexOf(":");
      return [valor.slice(0, corte), valor.slice(corte + 1)] as const;
    })
  );
  const asesores = await prisma.user.findMany({
    where: { storeId: STORE_ID, ...ADVISOR_WHERE },
    select: { id: true, name: true },
    orderBy: { name: "asc" }
  });
  const telefonos = await prisma.$queryRaw<Array<{ userId: string; phone: string }>>`
    SELECT "userId", phone FROM "UserPhone" WHERE "userId" = ANY(${asesores.map((a) => a.id)})
  `;
  const porUsuario = new Map(telefonos.map((t) => [t.userId, t.phone]));
  const abiertos = await prisma.retailAlertLog.findMany({
    where: { storeId: STORE_ID, alertType: ALERTA_PEDIDO, ...(recordatorio ? { periodKey: { startsWith: prefijo } } : {}), createdAt: { gte: new Date(Date.now() - VENTANA_FEEDBACK_MS) } },
    select: { userId: true }
  });
  const yaPedido = new Set(abiertos.map((a) => a.userId));

  const laboran = await laboranHoy(asesores.map((a) => a.id));

  let enviados = 0;
  for (const asesor of asesores) {
    const telefono = porUsuario.get(asesor.id);
    if (!telefono) {
      console.log(`SIN WHATSAPP  ${asesor.name}`);
      continue;
    }
    if (yaPedido.has(asesor.id)) {
      console.log(`YA PEDIDO     ${asesor.name}`);
      continue;
    }
    if (recordatorio && !laboran.has(asesor.id)) {
      console.log(`HOY DESCANSA  ${asesor.name}`);
      continue;
    }
    if (!enviar) {
      console.log(`SE MANDARÍA   ${asesor.name}`);
      continue;
    }
    if (enviados > 0) await new Promise((r) => setTimeout(r, PAUSA_MS));
    const ok = await enviarAvisoPorWhatsApp({ phone: telefono, text: recordatorio ? textoRecordatorio(asesor.name, notas.get(asesor.id)) : textoPedido(asesor.name) });
    if (ok) {
      await prisma.retailAlertLog.create({
        data: { storeId: STORE_ID, userId: asesor.id, periodKey: `${prefijo}${new Date().toISOString().slice(0, 10)}`, alertType: ALERTA_PEDIDO }
      });
      enviados += 1;
    }
    console.log(`${ok ? "ENVIADO      " : "NO SALIÓ     "} ${asesor.name}`);
  }
  if (!enviar) console.log("\n(Prueba: no se mandó nada. Agrega --enviar para mandar.)");
  if (enviar) console.log(`\nEnviados: ${enviados}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());

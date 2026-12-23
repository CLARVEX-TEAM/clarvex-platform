import { NextResponse } from "next/server";
import { NotificationType, Prisma } from "@/lib/prisma-client";
import { extendSubscription, monthlyAmount, retrocederSuscripcion } from "@/lib/billing";
import { getPayment, PagoInexistente, type MpPayment } from "@/lib/mercadopago";
import { verifyMpSignature } from "@/lib/mercadopago-webhook";
import { createNotifications } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { dispatchPushToUsers } from "@/lib/push";
import { sendOpsAlert } from "@/lib/webhooks";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/*
 * Aviso de configuración, con freno.
 *
 * Solo se avisa cuando FALTA el secreto: eso es un problema nuestro y hay que
 * arreglarlo hoy. Una firma que no coincide NO avisa a propósito — este
 * endpoint es público, así que cualquiera podría convertir el canal de
 * Telegram en su propio timbre mandando basura firmada al azar.
 *
 * El freno es por proceso y PM2 corre dos instancias: como mucho salen dos
 * avisos por ventana. Es aceptable; multiplicarlo por cada webhook no.
 */
const AVISO_CADA_MS = 6 * 60 * 60 * 1000;
const ultimoAviso = new Map<string, number>();

async function avisar(motivo: string, title: string, text: string) {
  const now = Date.now();
  if (now - (ultimoAviso.get(motivo) ?? 0) < AVISO_CADA_MS) return;
  ultimoAviso.set(motivo, now);
  await sendOpsAlert({ source: "mercadopago", title, text });
}

async function avisarSecretoFaltante() {
  await avisar(
    "secreto",
    "Webhook de Mercado Pago rechazando TODO",
      "Falta MERCADOPAGO_WEBHOOK_SECRET en el servidor, así que la verificación " +
      "de firma falla cerrada y cada pago recibe 401. Las suscripciones no se " +
      "están acreditando solas.\n\n" +
      "Se copia de Mercado Pago → Tus integraciones → la aplicación → Webhooks → " +
      "Clave secreta, se agrega al .env y se reinicia la app."
  );
}

/**
 * Mercado Pago devolvió el dinero (o el banco lo contracargó): se quita el mes que
 * dio ese pago. El estado guardado hace que repetir el aviso no quite otro.
 */
async function revertirPago(payment: MpPayment) {
  const revertido = await prisma.$transaction(async (tx) => {
    const pago = await tx.subscriptionPayment.findUnique({ where: { mpPaymentId: String(payment.id) }, select: { id: true, storeId: true } });
    if (!pago) return null;
    const { count } = await tx.subscriptionPayment.updateMany({ where: { id: pago.id, status: "approved" }, data: { status: payment.status } });
    if (count === 0) return null;
    await tx.$queryRaw`SELECT id FROM "Store" WHERE id = ${pago.storeId} FOR UPDATE`;
    const store = await tx.store.findUniqueOrThrow({ where: { id: pago.storeId }, select: { name: true, subscriptionPaidUntil: true } });
    if (!store.subscriptionPaidUntil) return null;
    const hasta = retrocederSuscripcion(store.subscriptionPaidUntil);
    await tx.store.update({ where: { id: pago.storeId }, data: { subscriptionPaidUntil: hasta } });
    return { tienda: store.name, hasta };
  });
  if (!revertido) return false;
  await avisar(
    `devuelto:${payment.id}`,
    "Mercado Pago devolvió una suscripción",
    `Se quitó el mes de ese pago a ${revertido.tienda}. Ahora está pagada hasta el ${revertido.hasta.toISOString().slice(0, 10)}.`
  );
  return true;
}

/** El pago entró y la suscripción quedó activa. */
async function avisarAGerencia(storeId: string, periodEnd: Date) {
  const managers = await prisma.user.findMany({ where: { storeId, active: true, role: { in: ["GERENTE", "SUBGERENTE"] } }, select: { id: true } });
  if (managers.length > 0) {
    const title = "Pago recibido ✅";
    const body2 = `Tu suscripción quedó activa hasta el ${periodEnd.toLocaleDateString("es-MX", { timeZone: "America/Monterrey", day: "numeric", month: "long" })}.`;
    await prisma.$transaction((tx) => createNotifications(tx, managers.map((m) => ({ storeId, userId: m.id, type: NotificationType.DAILY_SUMMARY, title, body: body2 }))));
    await dispatchPushToUsers(managers.map((m) => m.id), { title, body: body2, tag: "pago", url: "/suscripcion" }).catch(() => undefined);
  }
}

// Webhook de Mercado Pago. MP solo envía el id del pago; NO se confía en el
// cuerpo: se vuelve a consultar el pago a la API de MP con nuestro token (fuente
// de verdad). Idempotente por mpPaymentId. Responde 200 a lo que no aplica,
// para que MP no reintente en bucle. ⚠️ Si algo FALLÓ responde 500: con 200, un
// pago que coincidía con una caída no se acreditaba nunca y nadie se enteraba.
export async function POST(request: Request) {
  let paymentId: string | null = null;
  try {
    const url = new URL(request.url);
    const body = await request.json().catch(() => ({} as Record<string, unknown>));
    const data = (body as { data?: { id?: string } }).data;
    const type = (body as { type?: string; topic?: string }).type ?? (body as { topic?: string }).topic ?? url.searchParams.get("type") ?? url.searchParams.get("topic");
    paymentId = data?.id ?? url.searchParams.get("data.id") ?? url.searchParams.get("id");
    if (type && type !== "payment") return NextResponse.json({ ok: true, ignored: type });
    if (!paymentId) return NextResponse.json({ ok: true, ignored: "sin id" });

    // Firma (si hay secreto configurado): rechaza webhooks no firmados.
    const firma = verifyMpSignature(request, paymentId);
    if (!firma.ok) {
      if (firma.reason === "sin-secreto") {
        console.error(
          "webhook mercadopago: FALTA MERCADOPAGO_WEBHOOK_SECRET; se rechazan todos los pagos",
          paymentId
        );
        await avisarSecretoFaltante();
      } else {
        console.error(`webhook mercadopago: firma inválida (${firma.reason})`, paymentId);
      }
      return NextResponse.json({ error: "Firma inválida." }, { status: 401 });
    }

    const payment = await getPayment(paymentId);
    if (payment.status === "refunded" || payment.status === "charged_back") {
      return NextResponse.json({ ok: true, status: payment.status, reverted: await revertirPago(payment) });
    }
    if (payment.status !== "approved" || payment.currency_id !== "MXN") {
      return NextResponse.json({ ok: true, status: payment.status });
    }
    const storeId = payment.external_reference;
    if (!storeId) return NextResponse.json({ ok: true, ignored: "sin tienda" });

    // Idempotencia: si este pago ya se acreditó, no volver a extender.
    const existing = await prisma.subscriptionPayment.findUnique({ where: { mpPaymentId: String(payment.id) } });
    if (existing) return NextResponse.json({ ok: true, already: true });

    const store = await prisma.store.findUnique({ where: { id: storeId }, select: { id: true, pricePerUserMxn: true } });
    if (!store) return NextResponse.json({ ok: true, ignored: "tienda inexistente" });

    // Validación de monto: el pago debe cubrir la mensualidad esperada (usuarios
    // activos × precio). Se tolera 10% de deriva (altas/bajas entre checkout y
    // pago), pero se bloquea el subpago (p.ej. pagar $1 por una mensualidad alta).
    const activeUsers = await prisma.user.count({ where: { storeId, active: true } });
    const expected = monthlyAmount(activeUsers, store.pricePerUserMxn ? Number(store.pricePerUserMxn) : null);
    const paid = Number(payment.transaction_amount) || 0;
    if (paid + 0.01 < expected * 0.9) {
      console.error(`webhook mercadopago: monto insuficiente $${paid} < esperado $${expected} (tienda ${storeId}, pago ${payment.id})`);
      await avisar(
        `monto:${payment.id}`,
        "Pago de suscripción que no alcanza",
        `Entró un pago de $${paid} y la mensualidad es de $${expected}. No se acreditó: hay que revisarlo a mano (pago ${payment.id}).`
      );
      return NextResponse.json({ ok: true, ignored: "monto insuficiente" });
    }

    const periodEnd = await prisma.$transaction(async (tx) => {
      // Con la tienda bloqueada: dos pagos a la vez leerían la misma fecha y uno se perdería.
      await tx.$queryRaw`SELECT id FROM "Store" WHERE id = ${storeId} FOR UPDATE`;
      const vigente = await tx.store.findUniqueOrThrow({ where: { id: storeId }, select: { subscriptionPaidUntil: true } });
      const periodEnd = extendSubscription(vigente.subscriptionPaidUntil, new Date());
      await tx.subscriptionPayment.create({
        data: {
          storeId, mpPaymentId: String(payment.id), amountMxn: payment.transaction_amount,
          status: payment.status, method: payment.payment_method_id ?? payment.payment_type_id ?? null, periodEnd
        }
      });
      await tx.store.update({ where: { id: storeId }, data: { billingExempt: false, subscriptionPaidUntil: periodEnd } });
      return periodEnd;
    });

    // Un fallo al avisar no deshace el pago: ya está acreditado.
    await avisarAGerencia(storeId, periodEnd).catch((cause) => console.error("webhook mercadopago: no se pudo avisar", paymentId, cause));

    return NextResponse.json({ ok: true, credited: true });
  } catch (cause) {
    // El mismo pago llegó dos veces a la vez y la otra petición ya lo acreditó.
    if (cause instanceof Prisma.PrismaClientKnownRequestError && cause.code === "P2002") {
      return NextResponse.json({ ok: true, already: true });
    }
    console.error("webhook mercadopago:", paymentId, cause);
    if (cause instanceof PagoInexistente) return NextResponse.json({ ok: true, ignored: "pago inexistente" });
    await avisar(
      "fallo",
      "Un pago de Mercado Pago no se pudo procesar",
      `Falló el pago ${paymentId ?? "sin id"}. Mercado Pago lo va a reintentar; si el aviso se repite, hay que revisar que se acredite.`
    ).catch(() => undefined);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

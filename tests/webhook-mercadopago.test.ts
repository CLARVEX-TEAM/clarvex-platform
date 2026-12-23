import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import { extendSubscription, monthlyAmount, retrocederSuscripcion } from "../lib/billing";

// Ejecuta el handler real; solo sustituye la base, Mercado Pago y los avisos.
class PagoInexistente extends Error {}
class PrismaClientKnownRequestError extends Error { code = "P2002"; }

function escenario(inicial: Date | null = null) {
  const estado = {
    mp: "approved" as string, monto: 240, base: true,
    pagadaHasta: inicial, pagos: new Map<string, { id: string; storeId: string; status: string }>(), avisos: [] as string[]
  };
  const store = { id: "t", name: "Tienda", pricePerUserMxn: null };
  const leer = async () => { if (!estado.base) throw new Error("Base caída"); return { ...store, subscriptionPaidUntil: estado.pagadaHasta }; };
  const db = {
    $queryRaw: async () => [],
    store: { findUnique: leer, findUniqueOrThrow: leer, update: async ({ data }: { data: { subscriptionPaidUntil: Date } }) => { estado.pagadaHasta = data.subscriptionPaidUntil; } },
    user: { count: async () => 3, findMany: async () => [] },
    subscriptionPayment: {
      findUnique: async ({ where }: { where: { mpPaymentId: string } }) => estado.pagos.get(where.mpPaymentId) ?? null,
      create: async ({ data }: { data: { mpPaymentId: string; storeId: string; status: string } }) => {
        if (estado.pagos.has(data.mpPaymentId)) throw new PrismaClientKnownRequestError("repetido");
        estado.pagos.set(data.mpPaymentId, { id: data.mpPaymentId, storeId: data.storeId, status: data.status });
      },
      updateMany: async ({ where, data }: { where: { id: string; status: string }; data: { status: string } }) => {
        const pago = estado.pagos.get(where.id);
        if (!pago || pago.status !== where.status) return { count: 0 };
        pago.status = data.status;
        return { count: 1 };
      }
    }
  };
  const deps: Record<string, unknown> = {
    "next/server": { NextResponse: Response },
    "@/lib/prisma-client": { NotificationType: {}, Prisma: { PrismaClientKnownRequestError } },
    "@/lib/billing": { extendSubscription, monthlyAmount, retrocederSuscripcion },
    "@/lib/mercadopago": {
      PagoInexistente,
      getPayment: async () => {
        if (estado.mp === "caido") throw new Error("503");
        if (estado.mp === "inexistente") throw new PagoInexistente();
        return { id: 777, status: estado.mp, transaction_amount: estado.monto, currency_id: "MXN", external_reference: "t", payment_method_id: "visa", payment_type_id: null };
      }
    },
    "@/lib/mercadopago-webhook": { verifyMpSignature: () => ({ ok: true }) },
    "@/lib/notifications": { createNotifications: async () => undefined },
    "@/lib/prisma": { prisma: { ...db, $transaction: async (accion: (tx: typeof db) => unknown) => accion(db) } },
    "@/lib/push": { dispatchPushToUsers: async () => undefined },
    "@/lib/webhooks": { sendOpsAlert: async ({ title }: { title: string }) => { estado.avisos.push(title); } }
  };
  const exports: Record<string, unknown> = {};
  const code = ts.transpileModule(readFileSync("app/api/webhooks/mercadopago/route.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(code, { exports, require: (id: string) => { assert.ok(id in deps, id); return deps[id]; }, URL, Date, Map, console: { error() {} } });
  const { POST } = exports as typeof import("../app/api/webhooks/mercadopago/route");
  const llega = async () => {
    const r = await POST(new Request("http://localhost/api/webhooks/mercadopago", { method: "POST", body: JSON.stringify({ type: "payment", data: { id: "777" } }) }));
    return { status: r.status, cuerpo: await r.json() as Record<string, unknown> };
  };
  return { estado, llega };
}

test("si Mercado Pago o la base fallan se pide reintento, y al volver se acredita", async () => {
  for (const caida of ["mp", "base"] as const) {
    const { estado, llega } = escenario();
    if (caida === "mp") estado.mp = "caido"; else estado.base = false;
    assert.equal((await llega()).status, 500);
    assert.equal(estado.avisos.length, 1);
    estado.mp = "approved"; estado.base = true;
    assert.equal((await llega()).cuerpo.credited, true);
    assert.ok(estado.pagadaHasta! > new Date());
  }
});

test("un pago que no existe no se reintenta para siempre", async () => {
  const { estado, llega } = escenario();
  estado.mp = "inexistente";
  assert.equal((await llega()).status, 200);
  assert.deepEqual(estado.avisos, []);
});

test("el mismo pago repetido da un solo mes", async () => {
  const { estado, llega } = escenario();
  await llega();
  const hasta = estado.pagadaHasta!.getTime();
  assert.equal((await llega()).cuerpo.already, true);
  assert.equal(estado.pagadaHasta!.getTime(), hasta);
});

test("devolver el pago quita ese mes, una sola vez", async () => {
  const antes = new Date(Date.UTC(new Date().getUTCFullYear() + 1, 4, 10));
  const { estado, llega } = escenario(antes);
  await llega();
  estado.mp = "refunded";
  assert.equal((await llega()).cuerpo.reverted, true);
  assert.equal(estado.pagadaHasta!.toISOString(), antes.toISOString());
  assert.equal((await llega()).cuerpo.reverted, false);
  assert.equal(estado.pagadaHasta!.toISOString(), antes.toISOString());
});

test("devolver un pago que nunca se acreditó no quita nada", async () => {
  const antes = new Date("2027-05-10T00:00:00.000Z");
  const { estado, llega } = escenario(antes);
  estado.mp = "charged_back";
  assert.equal((await llega()).cuerpo.reverted, false);
  assert.equal(estado.pagadaHasta!.toISOString(), antes.toISOString());
});

test("un pago que no alcanza no se acredita y se avisa", async () => {
  const { estado, llega } = escenario();
  estado.monto = 1;
  assert.equal((await llega()).cuerpo.ignored, "monto insuficiente");
  assert.equal(estado.pagadaHasta, null);
  assert.equal(estado.avisos.length, 1);
});

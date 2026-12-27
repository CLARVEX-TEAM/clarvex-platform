import { NextResponse } from "next/server";
import type { ZodType } from "zod";
import { parseJson } from "@/lib/api";
import { claveDeLaPeticion, conIdempotencia } from "@/lib/idempotencia-db";

/**
 * Lo que se escribió sin señal y llega después.
 *
 * ⚠️ **Llega como FORMULARIO**, con el contenido en `datos`: es lo único que sabe
 * mandar la cola de Android con la app cerrada. La misma ruta sigue aceptando el
 * JSON de siempre.
 */
type Quien = { userId: string; storeId: string };

const AJENO = "Esto lo hizo otra persona en este teléfono. Que entre con su cuenta y lo reintente.";

/**
 * ⚠️ Nadie firma lo de otro: el teléfono puede haber cambiado de manos entre que
 * se escribió y que volvió la señal, y la sesión que entrega sería la equivocada.
 */
export function entregaAjena(form: FormData | null, session: Quien): NextResponse | null {
  const de = form?.get("de");
  return typeof de === "string" && de !== session.userId ? NextResponse.json({ error: AJENO }, { status: 403 }) : null;
}

/** El cuerpo de una captura, venga con señal (JSON) o de la cola (formulario). */
export async function leerEntrega<T>(request: Request, session: Quien, schema: ZodType<T>) {
  if (!(request.headers.get("content-type") ?? "").includes("multipart/form-data")) return parseJson(request, schema);
  const form = await request.formData().catch(() => null);
  const ajena = entregaAjena(form, session);
  if (ajena) return { response: ajena } as const;
  const datos = form?.get("datos");
  return parseJson(new Request(request.url, { method: "POST", body: typeof datos === "string" ? datos : "null" }), schema);
}

/** Escribe una sola vez aunque la misma entrega llegue repetida. Sin clave corre tal cual. */
export async function unaSolaVez(
  request: Request, session: Quien, route: string, cuerpo: unknown, escribir: () => Promise<NextResponse>
): Promise<NextResponse> {
  const clave = claveDeLaPeticion(request);
  if (!clave) return escribir();
  let rechazo: NextResponse | null = null;
  try {
    const { status, body } = await conIdempotencia(
      { clave, storeId: session.storeId, userId: session.userId, route, cuerpo: { userId: session.userId, cuerpo } },
      async () => {
        const salida = await escribir();
        // Un rechazo no escribió nada: se suelta la clave, o «Reintentar» daría el mismo no para siempre.
        if (!salida.ok) { rechazo = salida; throw new Error("rechazada"); }
        return { status: salida.status, body: await salida.json() as unknown };
      }
    );
    return NextResponse.json(body, { status });
  } catch (error) {
    if (rechazo) return rechazo;
    throw error;
  }
}

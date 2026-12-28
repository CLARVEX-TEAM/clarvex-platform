import { NextResponse } from "next/server";
import { isApiError, requireSession } from "@/lib/api";
import { fotoChica } from "@/lib/foto-chica";
import { getFromR2 } from "@/lib/r2";
import { canReadProfileKey } from "@/lib/r2-keys";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// GET /api/files/photo?k=<key> — sirve una foto de perfil desde R2 con las
// credenciales del servidor, sin depender del acceso público del bucket.
//
// Las fotos de perfil las ve todo el equipo, pero SOLO dentro de su tienda: la
// llave nueva lleva el storeId (`stores/<storeId>/profiles/…`) y se valida contra
// la sesión, así que un gerente de otra tienda no puede leerlas ni conociendo la
// llave. Ver canReadProfileKey en lib/r2-keys.
export async function GET(request: Request) {
  const session = await requireSession();
  if (isApiError(session)) return session;

  const key = new URL(request.url).searchParams.get("k") ?? "";
  if (!canReadProfileKey(key, session.storeId)) {
    return NextResponse.json({ error: "Ruta inválida." }, { status: 400 });
  }

  const object = await getFromR2(key);
  if (!object) return NextResponse.json({ error: "Foto no encontrada." }, { status: 404 });

  const foto = await fotoChica(Buffer.from(object.body), object.contentType);
  return new NextResponse(new Uint8Array(foto.cuerpo), {
    headers: {
      "Content-Type": foto.tipo,
      // Privada: la cachea el navegador del usuario, nunca un proxy compartido.
      "Cache-Control": "private, max-age=86400",
      "Content-Length": String(foto.cuerpo.length)
    }
  });
}

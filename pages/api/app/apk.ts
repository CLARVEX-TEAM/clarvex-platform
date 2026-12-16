import type { NextApiRequest, NextApiResponse } from "next";
import { createReadStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import { verificarDescarga } from "@/lib/apk-descarga";
import { archivoPublicado, rutaDelApk, versionPublicada } from "@/lib/version-app";

// Es más grande que los 4 MB a partir de los que Next avisa, y va por partes.
export const config = { api: { responseLimit: false, externalResolver: true } };

/**
 * Entrega el APK a quien traiga un enlace firmado.
 *
 * ⚠️ **Vive en `pages/` y NO en `app/`, y es la única.** Next 16 borra
 * `Content-Length` de toda respuesta de un `route.ts` (`FORBIDDEN_HEADERS` en
 * `next/dist/server/send-response.js`). `Actualizador.java` exige ese tamaño
 * antes de descargar, y ya está dentro de las APK repartidas: sin él, ningún
 * teléfono puede actualizarse. Falló así el 16 de diciembre de 2026 con la 1.10.
 * Lo cubre `tests/visual/descarga-apk.spec.ts`.
 *
 * ⚠️ **Aquí NO se pide sesión, y es deliberado.** Quien descarga es el
 * descargador nativo de Android, que va por fuera del WebView y no lleva la
 * cookie. La autorización la da el token, que solo se emite a una sesión válida
 * y caduca en diez minutos. Ver `lib/apk-descarga.ts`.
 */
export default async function handler(request: NextApiRequest, response: NextApiResponse) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.setHeader("Allow", "GET, HEAD");
    return response.status(405).json({ error: "Método no permitido." });
  }

  const { t } = request.query;
  const permiso = await verificarDescarga(typeof t === "string" ? t : "");
  if (!permiso) return response.status(401).json({ error: "Enlace de descarga inválido o caducado." });

  const version = versionPublicada();
  const archivo = archivoPublicado();
  if (!version || !archivo) return response.status(404).json({ error: "No hay ninguna versión publicada." });

  // ⚠️ El token dice PARA QUÉ VERSIÓN se emitió. Si mientras tanto se publicó
  // otra, se rechaza en vez de servir un binario cuyo SHA-256 ya no coincide
  // con el que la app va a comprobar: fallaría al instalar sin decir por qué.
  if (permiso.versionCode !== version.versionCode) {
    return response.status(409).json({ error: "Hay una versión más nueva. Vuelve a intentarlo." });
  }

  response.writeHead(200, {
    "Content-Type": "application/vnd.android.package-archive",
    "Content-Length": String(version.bytes),
    "Content-Disposition": `attachment; filename="clarvex-${version.versionName}.apk"`,
    "Cache-Control": "private, no-store"
  });
  if (request.method === "HEAD") return response.end();

  try {
    await pipeline(createReadStream(rutaDelApk(archivo)), response);
  } catch (error) {
    // Perder la señal a media descarga es normal en la tienda; lo demás, no.
    if ((error as NodeJS.ErrnoException).code !== "ERR_STREAM_PREMATURE_CLOSE") {
      console.error("[apk] no se pudo entregar la descarga", error);
    }
    response.destroy();
  }
}

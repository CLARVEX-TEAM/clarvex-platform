/**
 * Convierte la foto de perfil guardada en la BD (una URL pública de R2) en la
 * URL del proxy autenticado `/api/files/photo`.
 *
 * Se aplica en el CLIENTE, al renderizar, para no tener que migrar la base de
 * datos ni tocar las ~15 rutas que devuelven `photoUrl`.
 *
 * Deja pasar sin tocar:
 * - URLs firmadas de lo que NO es una foto de perfil (ya traen su permiso)
 * - `data:` URIs (perfiles cacheados del lock de escritorio)
 * - rutas relativas (ya convertidas) y enlaces externos
 *
 * ⚠️ **Una foto de perfil FIRMADA también va al proxy.** Su dirección cambia en
 * cada consulta, así que ni el navegador ni `public/sw.js` podían reconocerla:
 * se bajaba otra vez cada vez y sin señal no aparecía.
 *
 * Nota: el bucket público de Clarvex vive en `*.r2.dev` (ver R2_PUBLIC_URL). Si
 * algún día se migra a un dominio propio, hay que añadirlo aquí — el peor caso
 * es que la foto siga sirviéndose por la URL pública, nunca que se rompa.
 */
export function photoSrc(url: string | null | undefined): string | null {
  if (!url) return null;
  if (!url.startsWith("http")) return url; // relativa o data:
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return url;
  }
  if (parsed.hostname.endsWith(".r2.cloudflarestorage.com")) {
    const perfil = /\/((?:stores\/[^/]+\/)?profiles\/[^/]+)$/.exec(decodeURIComponent(parsed.pathname))?.[1];
    return perfil ? `/api/files/photo?k=${encodeURIComponent(perfil)}` : url;
  }
  if (!parsed.hostname.endsWith(".r2.dev")) return url; // externa
  const key = decodeURIComponent(parsed.pathname).replace(/^\/+/, "");
  if (!key || key.includes("..")) return url;
  return `/api/files/photo?k=${encodeURIComponent(key)}`;
}

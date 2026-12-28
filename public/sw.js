/*
 * La app sin internet.
 *
 * ⚠️ **Cada versión se guarda ENTERA o no se guarda.** Un HTML apunta a archivos
 * con el nombre de su build; mezclar el HTML de una versión con los archivos de
 * otra fue lo que dejó la app en blanco, y por eso durante meses no se guardó
 * nada. Aquí el paquete --pantallas, sus RSC y sus archivos-- vive en una caché
 * con el nombre del build y solo se usa cuando lleva la marca `LISTO`. La
 * anterior se borra después, nunca antes.
 *
 * ⚠️ **La red manda.** Con señal se pide siempre la pantalla al servidor; la
 * copia entra si no hay red, si el servidor responde 5xx (un despliegue) o si
 * tarda demasiado. Las reglas están en `docs/sin-conexion.md`.
 */
const ESTATICOS = "clarvex-team-v16";
const PANTALLAS = "clarvex-pantallas-";
const SUELTOS = "clarvex-next-sueltos";
// ⚠️ El mismo nombre está en `lib/copias-locales.ts`, que la borra al salir.
const DATOS = "clarvex-datos-v1";
// Las fotos de perfil. También se borra al salir.
const FOTOS = "clarvex-fotos-v1";
const LISTO = "/__listo";
const CORE_ASSETS = ["/manifest.webmanifest", "/icon.svg"];
const ESPERA_PANTALLA = 3000;
const ESPERA_DATOS = 8000;
const MAX_COPIAS = 120;
const MAX_FOTOS = 80;

/**
 * Lo que se puede consultar sin señal. Lista CERRADA: una consulta que decide
 * algo (retos, sesión, versión) o que caduca (credencial, enlaces) no va aquí.
 */
const CONSULTAS = new Set([
  "/api/schedules", "/api/shift-requests", "/api/kpis", "/api/kpis/dias", "/api/kpis/history", "/api/kpi-targets",
  "/api/mi-dia/mes", "/api/beneficios", "/api/uniforms", "/api/attendance", "/api/notifications", "/api/comments",
  "/api/kudos", "/api/inventory", "/api/surveys", "/api/shift-swaps", "/api/profile", "/api/conteos", "/api/conteos/diario", "/api/conteos/tags"
]);
/** Un conteo físico: `/api/conteos/<id>`, sin nada detrás. */
const UN_CONTEO = /^\/api\/conteos\/[^/]+$/;
/** Los conteos preguntan cada 3 segundos: guardar cada respuesta solo gastaría batería. */
const MIN_ENTRE_COPIAS = 10_000;
const ultimaCopia = new Map();
/** La pantalla dice qué periodo enseña, así que «hoy» puede servir la última copia de «hoy». */
const CON_FECHA_DE_HOY = new Set(["/api/kpis"]);

// Cambia al cerrar sesión: una respuesta que venía en camino ya no se guarda.
let generacion = 0;
let preparando = null;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(ESTATICOS).then((cache) => cache.addAll(CORE_ASSETS)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((key) => ![ESTATICOS, SUELTOS, DATOS, FOTOS].includes(key) && !key.startsWith(PANTALLAS))
        .map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  const datos = event.data || {};
  if (datos.tipo === "preparar") {
    preparando = preparando || preparar(datos)
      .then((listo) => ({ listo }), (error) => ({ listo: false, motivo: String(error && error.message) }))
      .finally(() => { preparando = null; });
    event.waitUntil(preparando.then((resultado) => event.ports[0] && event.ports[0].postMessage(resultado)));
  }
  if (datos.tipo === "guardar-pantalla") event.waitUntil(guardarPantalla(datos.ruta).catch(() => undefined));
  if (datos.tipo === "borrar-datos") {
    generacion += 1;
    ultimaCopia.clear();
    event.waitUntil(Promise.all([caches.delete(DATOS), caches.delete(FOTOS)]));
  }
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname === "/sw.js") return;

  if (url.pathname === "/api/files/photo" && request.mode !== "navigate") return event.respondWith(foto(event));
  if (url.pathname.startsWith("/api/")) {
    if (request.mode !== "navigate" && (CONSULTAS.has(url.pathname) || UN_CONTEO.test(url.pathname))) event.respondWith(consulta(event, url));
    return;
  }
  if (request.mode === "navigate") return event.respondWith(pantalla(request, url));
  if (request.headers.get("RSC") === "1") return event.respondWith(cambioDePantalla(request, url));
  if (url.pathname.startsWith("/_next/static/")) return event.respondWith(archivoDeNext(event));
  if (url.pathname.startsWith("/_next/")) return;

  // Dibujos, íconos y manifiesto: la copia primero y se refresca por detrás.
  event.respondWith(caches.match(request).then((copia) => {
    const red = fetch(request).then((respuesta) => {
      if (respuesta.status === 200) {
        const clon = respuesta.clone();
        event.waitUntil(caches.open(ESTATICOS).then((cache) => cache.put(request, clon)).catch(() => undefined));
      }
      return respuesta;
    });
    if (!copia) return red;
    red.catch(() => undefined);
    return copia;
  }));
});

/** Red primero. Si falla, responde 5xx o pasa de `espera`, la copia; sin copia, lo que diga la red. */
async function redOCopia(pedir, buscarCopia, espera) {
  const red = pedir();
  let reloj;
  const tarde = new Promise((resolver) => { reloj = setTimeout(() => resolver("tarde"), espera); });
  try {
    const primero = await Promise.race([red, tarde]);
    if (primero !== "tarde" && primero.status < 500) return primero;
    const copia = await buscarCopia();
    if (!copia) return primero === "tarde" ? await red : primero;
    red.catch(() => undefined);
    return copia;
  } catch (error) {
    const copia = await buscarCopia(true);
    if (copia) return copia;
    throw error;
  } finally {
    clearTimeout(reloj);
  }
}

/** La caché de la última versión que se guardó completa. */
async function paquete() {
  for (const nombre of (await caches.keys()).filter((key) => key.startsWith(PANTALLAS)).reverse()) {
    const cache = await caches.open(nombre);
    const marca = await cache.match(LISTO);
    if (marca) return { cache, ...(await marca.json()) };
  }
  return null;
}

async function pantalla(request, url) {
  try {
    return await redOCopia(() => fetch(request), async () => {
      const listo = await paquete();
      if (!listo) return null;
      const copia = await listo.cache.match(url.pathname);
      if (copia) return copia;
      // La raíz y las portadas las reparte el servidor; sin él, la de la última sesión.
      if (["/", "/advisor", "/manager"].includes(url.pathname) && listo.portada !== url.pathname) {
        return Response.redirect(listo.portada, 302);
      }
      return null;
    }, ESPERA_PANTALLA);
  } catch {
    return new Response(PAGINA_SIN_INTERNET, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } });
  }
}

/** Cambios de pantalla dentro de la app (RSC). El tramo pedido viaja en una cabecera, no en la dirección. */
function cambioDePantalla(request, url) {
  const tramo = request.headers.get("Next-Router-Segment-Prefetch");
  return redOCopia(() => fetch(request), async () => {
    const listo = await paquete();
    return listo && !tramo ? listo.cache.match(claveRsc(url.pathname)) : null;
  }, ESPERA_PANTALLA);
}
const claveRsc = (ruta) => "/__rsc" + ruta;

/** Los archivos de Next llevan su huella en el nombre: nunca cambian, así que la copia vale siempre. */
async function archivoDeNext(event) {
  const copia = await caches.match(event.request, { ignoreVary: true });
  if (copia) return copia;
  const respuesta = await fetch(event.request);
  if (respuesta.status === 200 && (respuesta.headers.get("Cache-Control") || "").includes("immutable")) {
    const clon = respuesta.clone();
    event.waitUntil(caches.open(SUELTOS).then((cache) => cache.put(event.request, clon)).catch(() => undefined));
  }
  return respuesta;
}

const hoyEnTienda = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Monterrey" });

function claveDeConsulta(url) {
  const clave = new URL(url);
  if (CON_FECHA_DE_HOY.has(clave.pathname) && clave.searchParams.get("date") === hoyEnTienda()) clave.searchParams.set("date", "hoy");
  return clave.href;
}

function consulta(event, url) {
  const clave = claveDeConsulta(url);
  const nacio = generacion;
  return redOCopia(async () => {
    const respuesta = await fetch(event.request);
    avisar(event.clientId, { tipo: "red" });
    if (respuesta.status === 200 && (respuesta.headers.get("Content-Type") || "").includes("json")) {
      event.waitUntil(guardarConsulta(clave, respuesta.clone(), nacio).catch(() => undefined));
    }
    return respuesta;
  }, async (sinRed = false) => {
    const copia = await (await caches.open(DATOS)).match(clave);
    if (copia) avisar(event.clientId, { tipo: "copia", sinRed, guardado: Number(copia.headers.get("X-Clarvex-Guardado")) });
    return copia;
  }, ESPERA_DATOS);
}

async function guardarConsulta(clave, respuesta, nacio) {
  if (Date.now() - (ultimaCopia.get(clave) || 0) < MIN_ENTRE_COPIAS) return;
  ultimaCopia.set(clave, Date.now());
  const cuerpo = await respuesta.blob();
  if (nacio !== generacion) return;
  const cache = await caches.open(DATOS);
  await cache.delete(clave);
  await cache.put(clave, new Response(cuerpo, {
    headers: { "Content-Type": "application/json", "X-Clarvex-Guardado": String(Date.now()) }
  }));
  if (nacio !== generacion) return void await caches.delete(DATOS);
  const claves = await cache.keys();
  await Promise.all(claves.slice(0, Math.max(0, claves.length - MAX_COPIAS)).map((vieja) => cache.delete(vieja)));
}

/** La llave de una foto cambia cuando la persona sube otra: la copia vale siempre y sale primero. */
async function foto(event) {
  const nacio = generacion;
  const copia = await (await caches.open(FOTOS)).match(event.request.url);
  if (copia) return copia;
  const respuesta = await fetch(event.request);
  if (respuesta.status === 200 && (respuesta.headers.get("Content-Type") || "").startsWith("image/")) {
    event.waitUntil(guardarFoto(event.request.url, respuesta.clone(), nacio).catch(() => undefined));
  }
  return respuesta;
}

async function guardarFoto(clave, respuesta, nacio) {
  const cuerpo = await respuesta.blob();
  if (nacio !== generacion) return;
  const cache = await caches.open(FOTOS);
  await cache.put(clave, new Response(cuerpo, { headers: { "Content-Type": cuerpo.type } }));
  if (nacio !== generacion) return void await caches.delete(FOTOS);
  const claves = await cache.keys();
  await Promise.all(claves.slice(0, Math.max(0, claves.length - MAX_FOTOS)).map((vieja) => cache.delete(vieja)));
}

/** La franja de arriba dice de cuándo son los datos. Ver `components/OfflineBanner.tsx`. */
async function avisar(clientId, mensaje) {
  const cliente = clientId && await self.clients.get(clientId);
  if (cliente) cliente.postMessage(mensaje);
}

/** Una pantalla y sus datos de navegación. Devuelve el HTML, para saber qué archivos usa. */
async function bajarPantalla(cache, build, ruta, puedeFaltar) {
  const html = await fetch(ruta, { cache: "no-store" });
  // El servidor manda a otro lado a quien no puede entrar ahí: esa pantalla no se guarda.
  if (html.redirected && puedeFaltar) return "";
  if (!html.ok || html.redirected) throw new Error(ruta);
  const texto = await html.text();
  if (!texto.includes(build)) throw new Error("otra versión");
  await cache.put(ruta, new Response(texto, { headers: { "Content-Type": "text/html; charset=utf-8" } }));
  const rsc = await fetch(ruta, { cache: "no-store", headers: { RSC: "1" } });
  if (rsc.ok && (rsc.headers.get("Content-Type") || "").startsWith("text/x-component")) {
    await cache.put(claveRsc(ruta), new Response(await rsc.text(), { headers: { "Content-Type": "text/x-component" } }));
  }
  return texto;
}
const archivosDe = (texto) => texto.match(/\/_next\/static\/[^"'\\\s)]+/g) || [];

/** Una pantalla con dirección propia (`/conteos/<id>`), dentro de la versión ya guardada. */
async function guardarPantalla(ruta) {
  const listo = await paquete();
  if (!listo || await listo.cache.match(ruta)) return;
  const texto = await bajarPantalla(listo.cache, listo.build, ruta, true);
  for (const archivo of archivosDe(texto)) if (!await listo.cache.match(archivo)) await listo.cache.add(archivo);
}

/**
 * Baja la versión `build` completa. Si algo falla o el servidor ya va en otra
 * versión, se tira lo bajado y se conserva la anterior.
 */
async function preparar({ build, rutas, portada }) {
  if (!build || !Array.isArray(rutas) || !rutas.includes(portada)) return false;
  const nombre = PANTALLAS + build;
  const cache = await caches.open(nombre);
  const firma = JSON.stringify({ build, portada, rutas });
  const marca = await cache.match(LISTO);
  if (marca && await marca.text() === firma) return true;
  try {
    const archivos = new Set();
    for (const ruta of rutas) {
      for (const archivo of archivosDe(await bajarPantalla(cache, build, ruta, ruta !== portada))) archivos.add(archivo);
    }
    // Las hojas de estilo traen las letras; se agregan a la cola conforme aparecen.
    const cola = [...archivos];
    const bajar = async () => {
      while (cola.length) {
        const archivo = cola.shift();
        if (await cache.match(archivo)) continue;
        const respuesta = await caches.match(archivo, { ignoreVary: true }) || await fetch(archivo);
        if (respuesta.status !== 200) throw new Error(archivo);
        if (archivo.endsWith(".css")) {
          for (const [, ruta] of (await respuesta.clone().text()).matchAll(/url\(["']?([^"')]+)/g)) {
            const letra = new URL(ruta, new URL(archivo, self.location.origin)).pathname;
            if (letra.startsWith("/_next/static/") && !archivos.has(letra)) { archivos.add(letra); cola.push(letra); }
          }
        }
        await cache.put(archivo, respuesta);
      }
    };
    await Promise.all([bajar(), bajar(), bajar()]);
    await cache.put(LISTO, new Response(firma, { headers: { "Content-Type": "application/json" } }));
  } catch (error) {
    // Si ya estaba lista y solo cambió la lista de pantallas, sigue sirviendo.
    if (!marca) await caches.delete(nombre);
    throw error;
  }
  await Promise.all((await caches.keys())
    .filter((key) => key === SUELTOS || (key.startsWith(PANTALLAS) && key !== nombre))
    .map((key) => caches.delete(key)));
  return true;
}

const PAGINA_SIN_INTERNET = `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sin conexión</title>
<style>:root{color-scheme:light dark}body{margin:0;min-height:100dvh;display:grid;place-items:center;font:16px/1.5 system-ui,sans-serif;background:#F7F6FB;color:#1B1035}main{max-width:19rem;padding:24px;text-align:center}h1{font-size:1.4rem;margin:0 0 8px}p{margin:0 0 24px;opacity:.75}a{display:block;min-height:48px;line-height:48px;border-radius:14px;font-weight:600;text-decoration:none;color:inherit}a.si{background:#6443B5;color:#fff}@media(prefers-color-scheme:dark){body{background:#0B0C0F;color:#F4F2FB}}</style>
<main><h1>Esta pantalla necesita internet</h1><p>Todavía no está guardada en este teléfono. Ábrela una vez con señal y después la verás sin conexión.</p><a class="si" href="">Intentar de nuevo</a><a href="/">Ir al inicio</a></main></html>`;

self.addEventListener("push", (event) => {
  if (!event.data) return;
  let data = { title: "CLARVEX Team", body: "Tienes una nueva notificacion.", icon: "/icon-192.png", tag: "clarvex-notification", url: "/notificaciones" };
  try { data = { ...data, ...event.data.json() }; } catch (_) {}

  // URLs ABSOLUTAS: con rutas relativas, Android/Chrome a veces no resuelve el
  // ícono grande y muestra un monograma gris ("A"). Absolutas siempre cargan.
  const iconUrl = new URL(data.icon || "/icon-192.png", self.location.origin).href;
  const badgeUrl = new URL("/badge-72.png", self.location.origin).href;

  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: iconUrl,
      badge: badgeUrl,
      tag: data.tag,
      data: { url: data.url || "/notificaciones" },
      // La venta en vivo se actualiza muchas veces al día: reemplaza la
      // anterior (mismo tag) sin sonar ni vibrar.
      renotify: !data.silencioso,
      silent: Boolean(data.silencioso),
      ...(data.silencioso ? {} : { vibrate: [200, 100, 200] })
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || "/notificaciones";
  const absolute = new URL(target, self.location.origin).href;
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      const existing = clientList.find((c) => c.url.startsWith(self.location.origin) && "focus" in c);
      if (existing) {
        return existing.focus().then((client) => {
          const focused = client || existing;
          if (focused && "navigate" in focused) {
            return focused.navigate(absolute).catch(() => focused);
          }
          return focused;
        });
      }
      return clients.openWindow(absolute);
    })
  );
});

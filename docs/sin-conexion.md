# La app sin internet

Tres partes, las tres hechas: abrir y consultar; conteos y marbetes; pendientes, «Enterado»
y lo demás.

## Cómo funciona

1. Con señal, a los 6 segundos de abrir, `components/PreparaSinConexion.tsx` le pide
   a `public/sw.js` que guarde las pantallas de `lib/rutas-sin-conexion.ts`. Después
   baja las consultas principales, como mucho cada media hora.
2. Sin señal, el service worker contesta con esa copia y avisa de qué hora es. La
   franja de arriba (`components/OfflineBanner.tsx`) lo dice.
3. `getSession()` usa la última sesión que el servidor dio por buena, hasta 7 días.
   No abre ninguna API: esas siguen exigiendo la cookie.

## Reglas que no se rompen

- **Una versión se guarda entera o no se guarda.** El paquete vive en
  `clarvex-pantallas-<build>` y solo se usa con la marca `/__listo`. La anterior se
  borra después. Mezclar versiones deja la app en blanco.
- **La red manda.** La copia entra sin red, con un 5xx o si la pantalla tarda más de 3 s
  (8 s en una consulta). Un 401 nunca se tapa con una copia.
- **`CONSULTAS` es una lista cerrada.** Nada que decida (sesión, retos, versión) ni que
  caduque (credencial, enlaces firmados).
- **Las direcciones adelantadas tienen que ser idénticas a las de la pantalla**, con los
  parámetros en el mismo orden. Si cambia una, cambia la otra.
- **Todo se borra** al salir, con un 401 y al entrar otra persona: `borrarCopias()` en
  `lib/copias-locales.ts`. La demo y «ahorro de datos» no guardan nada.
- La jornada guardada de otro día pasa por `jornadaDeHoy`: nunca «Venta de hoy» con la
  venta de ayer.
- `next.config.mjs` deja `BUILD_ID` en el entorno. Sin eso cada proceso del build
  calculaba el suyo y el paquete nunca se daba por completo.

## Fotos, recibos y «no hay» contra «no se pudo»

- **Fotos de perfil.** Viven en `clarvex-fotos-v1` y se borran con lo demás. `photoSrc` manda
  también las FIRMADAS a `/api/files/photo`: la firma cambia en cada consulta y así nunca se
  reconocían. El servidor las encoge a 512 px (`lib/foto-chica.ts`). Sin copia, salen las iniciales.
- **Recibo, Por día e Histórico** se bajan después de los KPIs (`consultasDePestanas`), porque
  sus periodos los dice el servidor. Un mes que ya está guardado se renueva una vez al día.
- ⚠️ **Una consulta que falló nunca se enseña como vacía.** Recibo decía «Sin recibos» sin señal.
  Todo estado vacío que venga de una consulta usa `SinDatos` cuando la consulta falló, y revisa
  `response.ok`: un 500 con `{}` también parecía «no hay nada».

## Contar marbetes sin señal

- La captura entra a la cola de siempre (`lib/cola-envio.ts`) y sale por
  `/api/conteos/sin-senal`, con su clave para no repetirse. Con la APK se entrega aunque la
  app esté cerrada: por eso viaja como formulario y no como JSON.
- **Dos personas, el mismo marbete.** Nadie borra a nadie: la que llega después ocupa el
  siguiente conteo libre (`destinoDeCaptura`, `lib/captura-diferida.ts`) y queda en
  auditoría como `cyclecount.sin-senal.movido`. Con los tres llenos se rechaza.
- Solo se corrige a otra persona si se veía su conteo y se quiso cambiar (`intencion`).
- Lo rechazado se queda en «Mis envíos» con el marbete y sus piezas.
- El día viaja con la captura (hasta 7 días). Si nadie abrió el conteo de dama, lo abre la
  primera entrega. Sin señal se parte del último guardado con `diarioDeHoy`.
- Con algo por enviar, lo nuevo se forma detrás aunque ya haya red: una corrección no puede
  llegar antes que lo que corrige.
- No se puede sin señal: abrir o cerrar el inventario, quitar marbetes ni cambiar etiquetas.

## Todo lo demás que se escribe sin señal

«Enterado», reacciones, comentarios, evidencias, reconocimientos, faltantes con foto,
solicitudes, cambios de descanso, encuestas, crear un pendiente y moverlo de estado.

- La pantalla llama a `enviarOGuardar`: lo manda y, si no sale en 8 s (30 con foto), lo deja
  en la cola con la MISMA clave. Si había llegado y se perdió la respuesta, no se repite.
- La ruta lo lee con `leerEntrega` (formulario de la cola o el JSON de siempre) y escribe
  dentro de `unaSolaVez`. ⚠️ Un rechazo suelta la clave: si no, «Reintentar» daría el mismo
  no para siempre.
- El campo `de` dice quién lo hizo. Si hoy entró otra persona al teléfono, 403.
- `usePorEnviar` mira solo la dirección de lo pendiente, porque en la APK la cola no
  devuelve el contenido al listar. Por eso el estado de un pendiente viaja en la dirección
  (`/estado?antes=…&ahora=…`).
- `antes` es lo que la persona veía: si alguien lo movió mientras tanto, no se pisa (409).
- Siguen necesitando señal: editar o borrar, aprobar solicitudes, publicar comunicados, el
  chat, la IA y entrar con el PIN.
- El celular de la tienda solo guarda su checklist: los conteos se le niegan a propósito.

## Pruebas

`tests/visual/sin-conexion.spec.ts` corta la red de verdad (también al service worker)
y simula una publicación a medias y otra completa. `tests/sin-conexion.test.ts` cubre
el cálculo y las listas.

⚠️ `navigator.onLine` no sirve para decidir: con el wifi de la plaza dice que sí hay
red. Manda lo que le pasó a la petición. Y como nunca se dio por desconectado, tampoco avisa
cuando vuelve: con la franja puesta, un toque pregunta a `/api/version` (`OfflineBanner`).

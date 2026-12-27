# La app sin internet

Tres partes. La 1 (abrir y consultar) está hecha; faltan la 2 (conteos y marbetes)
y la 3 (pendientes, «Enterado» y lo demás).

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

## Pruebas

`tests/visual/sin-conexion.spec.ts` corta la red de verdad (también al service worker)
y simula una publicación a medias y otra completa. `tests/sin-conexion.test.ts` cubre
el cálculo y las listas.

⚠️ `navigator.onLine` no sirve para decidir: con el wifi de la plaza dice que sí hay
red. Manda lo que le pasó a la petición.

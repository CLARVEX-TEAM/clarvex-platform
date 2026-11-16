# Auditoría de Clarvex — 15 de noviembre de 2026

Revisión de solo lectura, sin cambios en el código. Cubre la salud de producción y
los cuatro flujos diarios: **Conteo**, **Checklist**, **Entrada** y **Cobro**. Las
nueve rutas se comprobaron contra `app/**/page.tsx` y las nueve existen.

## Cómo se hizo, y lo que NO cubre

- Cada pantalla se describe **leyendo su código**: qué hace al guardar, qué pasa
  si falla la red o el servidor, y qué se ve mientras tanto.
- ⚠️ **No se pasaron `uxui-evaluator`, `interface-auditor`, `flow-checker` ni
  `ux-writing`**: no están instalados en esta máquina. Esto **no** es una
  evaluación contra sus 195 principios. Es una revisión de fallos reales de
  comportamiento, que en esta app son los que cuestan.
- ⚠️ **El pulido (`/design-auto --bolder` y `--a11y`) no se hizo.** Solo lo puede
  lanzar una persona. Tampoco se midió el contraste, porque no se tocó ningún
  color.
- No se corrieron ESLint ni el build: sin cambios de código no demuestran nada
  nuevo. TypeScript y las pruebas sí se corrieron.

## Salud de producción

| Qué | Estado |
|---|---|
| `/api/health` | `ok`, base de datos `ok` |
| PM2 | 2 workers `online` sobre la release `20261114-035426-670f987`; `bot-luna` detenido |
| Disco | 79 % (11 GB libres) |
| Memoria | 1.6 GB disponibles, 1 GB de swap en uso |
| Crons | 33 vigilados por `scripts/vigilar-crons.ts` cada día a las 13:00 UTC; la última corrida reporta **0 con problema** |
| TypeScript | sin errores |
| Pruebas | **1,887 de 1,888**: falla una (A-2) |
| Dependencias | 1 aviso alto: `zod` 4.5.4 (A-3) |

## Hallazgos

Ordenados por severidad. «Bloqueante» significa que detiene la operación de la
tienda.

| # | Flujo · archivo | Sev. | Qué se ve | Por qué importa | Remediación |
|---|---|---|---|---|---|
| B-1 | Conteo diario de dama · `components/conteos/ConteoDiario.tsx:178-235` | **bloqueante** | Si falla la señal al guardar piezas, abrir el conteo, corregir o quitar un marbete, **todos los botones quedan desactivados para siempre** y no aparece ningún mensaje. | `openToday`, `save`, `renumber` y `remove` no tienen `try/finally`. El `fetch` revienta, `setBusy(false)` nunca corre, y solo se sale recargando la pantalla. Con la señal del centro comercial esto pasa a diario, y la persona no sabe si lo que capturó se guardó. | Envolver cada una en `try { … } catch { setError("Sin conexión: no se guardó. Vuelve a intentarlo.") } finally { setBusy(false) }`. Leer el JSON del error con `.catch(() => ({}))`. |
| A-1 | Conteo · `components/conteos/ConteoDetail.tsx:605-656` | alta | «Teórico del kardex» dice **«Guardado»** aunque el servidor lo rechace. Agregar o quitar una pieza sin UPC falla en silencio, y al agregar **se borra lo tecleado**. | No se mira `res.ok`. El `catch` vacío choca con la regla de la casa: lo que no se guardó **siempre** se dice. El teórico es lo que se compara contra el conteo físico, y uno que no se guardó da un descuadre que nadie podrá explicar. | Comprobar `res.ok` en `saveKardex`, `addNoUpc` y `removeNoUpc`. Enseñar el error con el mismo `setError` del formulario. Limpiar los campos solo si se guardó. |
| A-2 | Global · `components/UpdatePrompt.tsx:61` | alta | El aviso de versión nueva queda **debajo de la barrita de gestos** de Android. Tocarlo puede mandar al inicio del teléfono en vez de actualizar. | Usa `fixed bottom-4` sin `--safe-bottom`. Es la única prueba en rojo (`tests/candado-huella.test.ts:235`) y lleva así desde el **27 de octubre**, 92 commits después. Una suite en rojo deja de vigilar: el siguiente fallo real ya no se nota. | `bottom-[calc(5rem+var(--safe-bottom))]`, igual que `PwaRegister.tsx:425` y `ActualizacionApp.tsx:218`. La prueba se pone en verde sola. |
| A-3 | Dependencias · `package.json:57` | alta | Nada visible. | `zod` < 4.6.6 puede agotar la memoria validando colecciones enormes. Las APIs validan con zod lo que llega de fuera, y el servidor tiene 3.7 GB para dos workers. | Subir a `zod@^4.6.6`. Es un parche menor; correr las pruebas después. |
| A-4 | Conteo · `components/conteos/ConteoDetail.tsx:128-143` | alta | Cerrar o reabrir un conteo sin señal **no hace nada** y no lo dice. Si el servidor lo rechaza, tampoco. | Quien cierra cree que el inventario quedó cerrado y se va. Sigue abierto y otra persona puede seguir capturando. | Comprobar `res.ok` y avisar «No se pudo cerrar el conteo. Sigue abierto.». |
| A-5 | Marbetes · `components/conteos/ConteosMarbetes.tsx:48-98` | alta | Dar de alta un rango sin señal deja una excepción sin atender y ningún mensaje. Cambiar zona o estado de varios marbetes **vacía la selección aunque falle**. | Sin `catch` en `addRange` ni en la edición masiva, y sin `res.ok` en esta última. La persona ve la selección vacía y lo da por hecho. | `catch` con `setError`, comprobar `res.ok` y vaciar la selección solo si se guardó. |
| M-1 | Suscripción · `app/suscripcion/page.tsx:57-62` | media | Si al abrir no hay señal, se queda en **«Cargando…» para siempre**. | `getSession().catch(() => {})`: es exactamente el patrón que dejaba colgadas las pantallas en agosto (ver CLAUDE.md, «Un fallo de RED no es "no hay sesión"»). Un `.catch` vacío no arregla el cuelgue, lo esconde. | Usar `useSession` de `lib/use-session.ts`, que reintenta al volver la señal. |
| M-2 | Checklist, Configuración, Mi día, Conteos · lectura de `response.json()` **antes** de mirar `response.ok` (`app/checklist/page.tsx:155,286,326`, `app/checklist/config/page.tsx:42,108`, `app/mi-dia/page.tsx:181`, `ConteoDetail.tsx:448`) | media | Cuando el proxy devuelve un 502 en HTML (un despliegue, un worker reiniciando), la persona lee **`Unexpected token '<'…`**, en inglés, en vez de un mensaje útil. | El error técnico se enseña tal cual. Además, en `ConteoDetail.tsx:448` ese caso se presenta como «Sin conexión», que manda a buscar la señal cuando el problema es del servidor. | Un ayudante `leerJson(res)` que devuelva `{}` si el cuerpo no es JSON, y un mensaje por código: «El servidor no respondió bien. Vuelve a intentarlo en un minuto.». |
| M-3 | Configuración del checklist · `app/checklist/config/page.tsx:79-99` | media | Reordenar enseña el nuevo orden aunque el servidor rechace uno de los dos cambios. | `Promise.all` de dos `PATCH` sin mirar `ok`. Si falla solo uno, quedan **dos puntos con el mismo orden**, y el checklist de la tienda aparece revuelto al día siguiente. | Comprobar `ok` en los dos y deshacer el cambio optimista si alguno falla, como ya hace `remove`. |
| B-L1 | Servidor | baja | — | `bot-luna` está en PM2 como `stopped`. Si se dejó de usar, ensucia `pm2 list`; si debía correr, lleva caído sin aviso. | Confirmar cuál de las dos. Si sobra, `pm2 delete bot-luna && pm2 save`. |

## Lo que está bien, para no tocarlo

- **Checklist** (`app/checklist/page.tsx`): sin señal, las fotos se encolan y se
  dice («la foto quedó guardada y se envía sola»), y si no hay sitio para
  guardarlas también se dice. Es el modelo a copiar en Conteos.
- **Lista de conteos y marbetes**: las cargas usan `useCargaConReintento` y la
  acción principal («nuevo conteo») ya cubre el caso de una respuesta sin `id`
  ni `error`.
- **Captura por marbete** (`ConteoDetail.tsx:437`): sí avisa cuando no hay
  conexión.
- **Mi día**: sin red enseña la última copia y marca que no está al día.
- **Login**: todas sus ramas ponen un mensaje de error.

## Corregido en `fix/auditoria-conteos-checklist`

Todos los hallazgos menos B-L1 (`bot-luna`), que es una decisión y no un fallo.
Entraron además dos pedidos hechos al revisar este informe:

- **El checklist cambia de día solo a medianoche** (`lib/use-cambio-de-dia.ts`).
  Antes la pantalla seguía con el día anterior hasta cerrar la app por completo,
  y como la fecha cargada viaja con cada captura, marcar una tarea a la mañana
  siguiente la marcaba **en el día de ayer**. Ahora se revisa al volver a la app
  y con un único temporizador a medianoche.
- **El conteo diario de dama se abre solo** al entrar, para cualquiera del
  equipo y solo para hoy. Abrir otro día sigue siendo de gerencia, y la
  apertura va bajo `pg_advisory_xact_lock` para que dos teléfonos que entran a
  la vez no creen dos conteos del mismo día.

La auditoría anterior, del 2 de octubre de 2026, sigue en el historial de git
(`115c9b8`).

## Orden sugerido

1. **B-1**: es lo único que deja la pantalla inservible, y en el conteo diario.
2. **A-1, A-4, A-5**: todos en Conteos, el flujo de todos los días, y se
   arreglan juntos con la misma forma.
3. **A-2 y A-3**: ponen la suite en verde y quitan el aviso de seguridad.
4. **M-1 a M-3**: después.

Los arreglos 1 a 3 son solo de web: llegan a la APK sin publicar una nueva.

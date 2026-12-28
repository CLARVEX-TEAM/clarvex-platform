# AGENTS.md

## ⚠️ Kimi y Claude trabajan juntos — léelo antes de tocar nada

Desde el 28 de noviembre de 2026 hay DOS agentes en este proyecto. El acuerdo
completo está en `docs/dos-agentes.md`. Lo mínimo:

- **Kimi trabaja en `D:\Documents\clarvex-kimi`** (su propio worktree), nunca
  en `D:\Documents\New project`, que es de Claude.
- **Nunca directo en `main`.** Rama `kimi/<tema>` y PR. Solo Adrián integra.
- **Al empezar y al terminar cada paso**, leer y escribir el tablero:
  `D:\Documents\clarvex-coordinacion\tablero.md` (archivos tomados, pedidos,
  bitácora). Sin secretos ahí.
- **Todo PR que toque `middleware.ts`, auth, sesiones, migraciones, comisiones
  o pagos pide revisión a Claude** en el tablero antes de integrarse.
- ⚠️ Los candados del kiosko (`checklistOnly`) y de la demo viven SOLO en el
  middleware (`lib/candados-api.ts`); `requireSession` no los repite. Una ruta
  que el middleware deje pasar sin aplicarlos queda abierta para los dos. Pasó
  el 27 nov 2026 con las rutas de Retool.

## La venta del día llega de Power BI cada media hora — 20 de diciembre de 2026

En temporada alta Adrián no quiere subir la venta a mano durante el día. Una
rutina de OpenBot abre el informe «CSL» de Power BI con la cuenta de la tienda,
pone el botón en **Natural**, elige mes y día de hoy, lee la tabla por asesor y
la aplica con `scripts/ventas-powerbi.ts` (reglas en `lib/ventas-powerbi.ts`).

- Comprobado contra el corte del POS del 19: venta, tickets y piezas cuadran al
  peso y SIN IVA. Power BI no enseña centavos.
- ⚠️ **El corte del POS manda, salvo que Power BI ya vaya ADELANTE.** Con
  `PosCorte` en el día, Power BI solo escribe si su venta supera la del último
  corte (más de $10, por el redondeo), y nunca baja a nadie
  (`decidirSobreCorte`). Antes no escribía nada: el 20 de diciembre un corte a
  las 15:21 congeló la venta en $102,139. Solo acepta hoy o ayer.
- ⚠️ «EMPLOYEE DEFAULT» son devoluciones sin dueño: se ignoran, igual que el POS.
- ⚠️ Capturar KPIs sin meta la deja en CERO; cada fila viaja con la meta que ya
  tenía la persona.
- «Mi día», Inicio y KPIs de Retool dicen de dónde salió la última venta y a qué
  hora (`lib/origen-venta.ts`): Power BI, corte del POS o captura manual. La hora
  de los DATOS de Power BI llega en `dataUpdated` del JSON, tal cual la pinta el
  informe; sin ella solo se dice cuándo se leyó. Se guarda al final del detalle
  de `kpi.powerbi` como `[datos <ISO>]`: no quitar esa marca.
- La llave de captura no sale del servidor: OpenBot copia el JSON por `scp` y
  ejecuta el script por `ssh`, como la rutina de Axo Feed. Cada aplicación deja
  `kpi.powerbi` en `AuditLog`.
- ⚠️ **Todo script con Prisma va con `node --env-file=.env --import tsx`.**
  Prisma 7 ya no lee el `.env` solo: con `pnpm exec tsx` a secas la auditoría
  del kardex falló a diario del 17 de noviembre al 20 de diciembre sin que nadie
  lo viera. El crontab ya se corrigió (respaldo en `/home/ubuntu/logs/`).

## La foto del bot de WhatsApp no se cambia por la API — 22 de diciembre de 2026

⚠️ `POST /chat/updateProfilePicture` de Evolution 2.3.7 abre una segunda conexión y no
cierra la primera: las dos se expulsan más de una vez por segundo (`conflict: replaced`) y el
estado sigue diciendo `open`. Pasó 13 minutos el 22 de diciembre. Se arregla con
`docker restart evolution-api` (la sesión vive en Postgres y Redis; no pide código) y se
comprueba contando `"type":"replaced"` en su log, no con el estado. La foto se cambia desde
el teléfono del bot.

## La app abre sin internet — 27 de diciembre de 2026

La app abre sin señal y enseña lo último guardado, con la hora de esos datos en la franja
de arriba. También se cuentan marbetes sin señal, se pone «Enterado» y se
mandan pendientes, comentarios, reconocimientos, faltantes, solicitudes y encuestas.
Reglas completas en `docs/sin-conexion.md`. Lo que más importa:

- ⚠️ `public/sw.js` guarda cada versión ENTERA o no la guarda, y borra la anterior después.
  Mezclar el HTML de una con los archivos de otra deja la app en blanco.
- ⚠️ Lo guardado son ventas y comisión de una persona: se borra al salir, con un 401 y al
  entrar otra (`lib/copias-locales.ts`). Quien guarde algo nuevo lo agrega ahí.
- Una pantalla o consulta nueva que deba verse sin señal se agrega en
  `lib/rutas-sin-conexion.ts` y, si es consulta, también en `CONSULTAS` de `public/sw.js`.
- La versión del build se calcula una sola vez (`next.config.mjs`).
- ⚠️ Si dos personas cuentan el mismo marbete sin señal, la segunda pasa al siguiente conteo
  libre; nunca se borra a nadie (`lib/captura-diferida.ts`).
- ⚠️ Una consulta que falló nunca se enseña como «no hay»: va `SinDatos`
  (`components/ui/SinDatos.tsx`). El 27 de diciembre Recibo decía «Sin recibos» sin señal.
- Las fotos de perfil siempre pasan por `/api/files/photo` (`lib/photo-src.ts`), aunque lleguen
  firmadas: sin dirección fija no se pueden guardar en el teléfono.
- Una pantalla nueva que GUARDE algo usa `enviarOGuardar` (`lib/enviar-o-guardar.ts`) y su
  ruta, `leerEntrega` + `unaSolaVez` (`lib/entrega-diferida.ts`). ⚠️ Con `fetch` a secas lo
  escrito sin señal se pierde, y sin `unaSolaVez` puede llegar dos veces.

## «Mi día» enseña el mes, los turnos y las promociones — 27 de diciembre de 2026

En 30 días de uso, casi 6 de cada 10 salidas de «Mi día» eran a KPIs o a Horarios, y la
encuesta de diciembre pidió «¿cómo voy en el mes?». Por eso ahora están ahí mismo.

- **Tu mes** (`/api/mi-dia/mes`, `lib/mes-en-curso.ts`): venta, meta y comisión salen de
  `getKpiReport` y `buildCommissionPerson`, sin fórmula propia. Gerencia ve la tienda. Va
  aparte de `/api/mi-dia` para no frenar la pantalla que más se abre.
- **Promociones y avisos** (`lib/promociones-vigentes.ts`): la vigencia se lee del texto.
  Sin fecha clara, solo se enseña una semana y mientras no se lea.
- ⚠️ **La portada la decide el SERVIDOR.** La APK se reconoce por su User-Agent y la PWA
  instalada por la cookie `clarvex_instalada`, que pone `PwaRegister`. Antes el middleware
  mandaba a `/advisor` y la pantalla corregía después: ese brinco costaba de 0.6 a 1.7 s.
- En la barra web, Horarios sustituye al Chat (0 mensajes en 30 días), que sigue en «Más».

## Broma del Día de los Inocentes — 28 de diciembre de 2026

Al abrir la portada, la app se pone de cabeza tres segundos y sale «¡Inocente palomita!»
(`components/campana/Inocentes.tsx`). Una vez por aparato; un toque la endereza. No sale
en la demo, en el celular de la tienda ni con «reducir movimiento».

- Solo vale el 28 de diciembre de 2026: la fecha está escrita en `DIA`.
- ⚠️ Gira la transición de vista del navegador, no el `body`: un `transform` ahí vuelve
  relativo cada `position: fixed` y mueve la barra de abajo.

## Santa pasa el 24 y el 25 — 24 de diciembre de 2026

Al entrar al inicio de la app (o a Inicio de Clarvex One) Santa cruza la pantalla y su
estela escribe «¡Feliz Navidad!». Una vez al día por aparato, se quita con un toque y
vuelve al tocar la tienda de la banda (en Clarvex One, el trineo).

- El dibujo en movimiento está en `lib/noche-de-santa.ts`; Clarvex One lleva la misma
  copia en `frontend/utils/nocheDeSanta.ts`. Cambiar las dos.
- Espera a que no haya nada encima (bienvenida, huella, avisos) y nunca sale con
  «reducir movimiento» activado. El celular de la tienda no la ve: no tiene esa banda.
- La nieve de la banda y los focos que titilan salen todo diciembre, hasta el 25.
- También nieva sobre la pantalla y la nieve se junta: encima de la barra de abajo en la
  app, al pie de la ventana en Clarvex One (`lib/nevada.ts` y su copia
  `frontend/utils/nevada.ts`). ⚠️ Nieva 75 segundos por apertura y el lienzo se detiene:
  no hacerlo continuo, gasta batería. La barra se reconoce por `data-barra-abajo`.

## Los temas cambian solos durante el año — 23 de diciembre de 2026

San Valentín, primavera, Día de las Madres, verano, regreso a clases, fiestas patrias,
Día de Muertos y Buen Fin usan los mismos lugares que diciembre: acceso, saludo, serie,
tarjeta del día y Clarvex One. Entre una y otra la app vuelve a la normalidad.

- Fechas y saludos: `lib/navidad.ts`. Dibujos en `public/branding/temporadas/` y colores
  en `app/temporadas.css`; cada tema solo define variables `--t-*`, y el lugar de cada
  adorno sigue en `navidad.css`. Retool lleva su copia: `frontend/utils/navidad.ts`,
  `components/shell/temporadas.css` y `assets/temporadas/`. Cambiar los dos.
- El Buen Fin se calcula: del lunes anterior al puente de noviembre hasta un día después.
- El 10 de mayo el saludo va sin nombre: no toda persona es mamá.
- ⚠️ La página de acceso de Retool usa `fiestasDecembrinas`, no `temporada`: su plantilla
  solo tiene dibujos de diciembre.

## Año Nuevo en la banda de temporada — 22 de diciembre de 2026

Del 26 al 31 de diciembre la banda del saludo enseña el Cerro de la Silla y un cronómetro
para el 1 de enero; a las 12 cambia sola al festejo, que dura hasta el 5. Sale por FECHA de
Monterrey (`lib/navidad.ts`); Retool lleva su copia en `frontend/utils/navidad.ts`.

## Comparativo del mes en Retool — 22 de diciembre de 2026

Clarvex One → Reportes → «Comparativo del mes» (`/comparativo`): el mes retail en
curso contra el año anterior y con cuánto cierra. Se consulta sola cada 2 minutos.
El cálculo está en `lib/comparativo-mes.ts` y sale por
`/api/admin/retool/kpis?view=comparativo`.

- Se compara 364 días atrás, para que caiga el mismo día de la SEMANA. Hoy va
  aparte: entra a la comparación mañana, ya cerrado.
- Diciembre de 2025 no existe en Clarvex: sale del RDV, en
  `/home/ubuntu/clarvex/compartido/comparativo/<tienda>.json`, fuera del repositorio.
  ⚠️ No subir esas ventas a git. Desde enero de 2027 el año anterior sale de
  `Kpi`, que siempre manda sobre ese archivo.
- ⚠️ La comisión no tiene fórmula propia: usa `lib/commission.ts`. Cada puesto de
  gerencia ve solo la suya; las dos, solo la cuenta administrativa.
- La meta que falta cargar en diciembre de 2026 la dio Adrián y va en ese archivo; en
  otro mes se estima, y desaparece cuando ya hay meta en todos los días.

## El calendario retail es el de la empresa, no el ISO — 22 de diciembre de 2026

`lib/calendario-retail.ts` es la ÚNICA copia de la regla: semanas de domingo a sábado,
el año arranca el domingo entre el 30 de diciembre y el 5 de enero, ahí la semana
vuelve a ser la 1, y los meses son 4-4-5. Si el año trae 53 semanas, la de más va en
enero. Comprobado contra el Concentrado de la tienda de 2023 a 2026.

- En 2026 da lo mismo que la semana ISO; en 2027 la ISO deja todo el año una abajo.
- ⚠️ **Nunca buscar KPIs por `weekNumber`**: se repite cada año, y la «semana 1» de
  2027 escribía sobre la de 2026. Se busca por fechas. Las capturas mandan
  `weekStart`; sin él se toma la semana más cercana con ese número.
- Retool lleva su copia en `frontend/utils/semanaRetail.ts`.
- **Comisión:** un nivel termina donde empieza el siguiente. Entre 99.99 y 100 % paga
  el de abajo; antes no casaba ninguna regla y salía $0.
- **Mercado Pago:** si algo falla el webhook responde 500 para que reintente, y un
  pago devuelto o contracargado quita el mes que dio, una sola vez.

## Beneficios de BenefitHub — 18 de diciembre de 2026

Axo ya da BenefitHub a su gente (club de descuentos); Clarvex lo acerca en
`/beneficios`, con el logo de BenefitHub × Clarvex autorizado por Axo. El logo
oficial está en `public/branding/benefithub-logo.png` y va sobre fondo blanco en
los dos temas: es azul marino y no se recolorea.

- Los datos salen del Excel que exporta gerencia:
  `node --import tsx scripts/importar-beneficios.ts <xlsx>` reescribe
  `lib/beneficios-datos.json`. Los vencidos se ocultan solos.
- ⚠️ El JSON lleva los códigos de cupón: solo lo sirve `/api/beneficios`, con
  sesión y nunca a la demo ni al kiosko. No importarlo desde una pantalla.
- Solo para gente de Axo. Hoy todas las tiendas reales lo son; una tienda de
  otra empresa va en `TIENDAS_SIN_BENEFITHUB`.
- El bot contesta «beneficios», «convenios», «cupones» o «descuentos para
  empleados» con la lista; «descuento» a secas es el margen DTO y no lo toca.
- Logos de cada marca: `node --import tsx scripts/logos-beneficios.ts` los baja
  del sitio de la marca a `public/beneficios/` (96 px). Sin logo usable (menos
  de 48 px, acortador o red de afiliados) va el ícono de la categoría.

## La descarga de la APK vive en `pages/` — 16 de diciembre de 2026

⚠️ Next 16 borra `Content-Length` de toda respuesta de un `route.ts`, y
`Actualizador.java` exige ese tamaño antes de bajar nada: la 1.10 daba «el
tamaño de la actualización es inválido». Por eso `/api/app/apk` está en
`pages/api/app/apk.ts`, la única ruta de ese tipo. No moverla a `app/`: lo cubre
`tests/visual/descarga-apk.spec.ts` contra el servidor construido. Al convivir
`pages/` y `app/`, Next tipa `usePathname()` y `useParams()` como posibles nulos.

## Marca nueva «Siete» y violeta en lugar del azul — 16 de diciembre de 2026

Clarvex tiene siete letras y la semana siete días: se enciende la de hoy
(domingo = c, lunes = l). El ícono de la app es la «x» y el de Clarvex One un 7
de siete puntos. `lib/marca.ts` es la ÚNICA copia del dibujo; Retool lleva la
suya en `frontend/utils/marca.ts`.

- Los íconos no se editan a mano: `npx tsx scripts/generate-icons.ts`, y con la
  ruta `res/` de clarvex-movil regenera también los de Android.
- El azul se giró a violeta conservando la claridad de cada color, para no mover
  contrastes. ⚠️ El naranja `#FF4A1C` es solo «hoy» y el ícono: no usarlo como
  botón ni alerta. Siguen azules a propósito el clima, el AUR y los estados
  (vacaciones, permiso) que ya convivían con un violeta.
- `BrandIntro` conserva la C anterior hasta que se adapte el inicio de sesión.

## Los horarios avisan al PUBLICAR, no al guardar — 15 de diciembre de 2026

Un turno mal puesto le llegó a la persona antes que su corrección: el bot avisaba
solo a los 15 minutos de guardar. Ahora `wa-horarios-semana` reparte únicamente
lo que gerencia publicó (`lib/horarios-publicados.ts`,
`/api/admin/capture/schedules/publicar`).

- Se publica por HUELLA y por persona, en `RetailAlertLog` con
  `HORARIOS_PUBLICADOS`. ⚠️ Si el horario cambia después de publicarlo, la huella
  deja de coincidir y no sale nada hasta volver a publicar.
- `version` viaja de la revisión al envío: con otro guardado en medio, 409.
- Vale para TODAS las tiendas: la que no publique no recibe avisos de horario.
- Publicar puede mandar la tabla al grupo con mención a todos. Es una excepción
  pedida por Adrián a «en el grupo solo comunicados».
- Las imágenes del bot llevan la marca de Clarvex One y las horas con am y pm.

## El turno corto resta hasta las 10½ h — 19 de diciembre de 2026

Programar a alguien de 13:00 a 21:00 dejaba el banco en 0 aunque trabajara 2½ h
menos que la jornada de 10:30 a 21:00. Ahora lo que el turno quede por debajo de
10½ h se descuenta (`shortShiftDebit` en `lib/hours-balance.ts`). Lo pidió Adrián
por Itzel; sustituye a «un turno corto programado no resta».

- Exige entrada y salida, igual que la jornada larga; no se cobra dos veces lo
  que ya resta salir antes o entrar tarde con permiso.
- ⚠️ No aplica el 24, 25 y 31 de diciembre ni el 1 de enero: por eso el saldo
  recibe la FECHA. Tampoco a quien es de medio turno (`MEDIO_TURNO`, por id de
  usuario; hoy Sophia, de 12:00 a 21:00).
- ⚠️ Los cierres de 12:00 a 22:00 del 21 al 23 de diciembre de 2026 tampoco restan
  (`CIERRE_SIN_UBER`): la tienda recorrió la entrada porque no se pagaba Uber.
- Solo hacia adelante: los saldos ya guardados no se recalcularon.

## La jornada larga programada suma al banco — 15 de diciembre de 2026

El saldo se medía solo contra el horario del día: quien tenía 9:30–22:00 y lo
cumplía quedaba en 0, con dos horas trabajadas de más. Ahora lo que el turno
pase de 10½ h se acredita (`longShiftCredit` en `lib/hours-balance.ts`).

- Solo suma, desde UNA hora de más y con entrada y salida. Un turno corto
  programado sí resta desde el 19 de diciembre (ver arriba), y el 24 de diciembre (9:00–20:00) no suma su media hora.

## Clarvex Wrapped — 16 de diciembre de 2026 (abierto al equipo)

El año de cada persona en pantallas tipo historia, en `/wrapped`. El cálculo está
en `lib/wrapped.ts` y la ruta `/api/wrapped` solo responde lo de quien pregunta.

- Abierto con `WRAPPED_ABIERTO=1` en el `.env`, con el visto bueno de Adrián. Sin
  ella solo lo ve administración de plataforma y no sale la tarjeta de entrada.
- Pantalla sin dato, pantalla que no se enseña. Contra el año anterior solo se
  comparan los meses retail completos que existan en los DOS años.
- Del equipo sale el lugar y entre cuántos, nunca nombres ni importes. El orden
  es por venta total acumulada, NO el de KPIs: contra la meta, los días con meta
  y sin captura no contaban y eso movía el lugar.
- Las escenas salen de las letras de la marca (`components/wrapped/Escenas.tsx`).
  Solo aquí el naranja va en grande.
- Las comisiones salen del mismo cálculo que KPIs → Comisión, solo de meses
  cerrados (`lib/wrapped-comision.ts`), y dicen que son un estimado.
  Se ven según `WRAPPED_COMISIONES`: `1` o una lista de números de empleado.

## La falta por 3 retardos la registra gerencia — 16 de diciembre de 2026

Con 3 retardos en el mes RETAIL se regresa a la persona y ese día es falta. Antes
la app solo avisaba; ahora se captura en Clarvex One → Asistencia → «Sin marca» →
«FALTA X 3 RETARDOS» (`sentHome` en `/api/admin/capture/attendance`). Vale el
mismo día del tercero o uno posterior.

- Nunca sale sola, y el servidor rechaza el lote si no los tiene. Los mismos
  retardos no cuestan dos días: después hace falta uno nuevo (`puedeRegresarse`).
- Se guarda `ABSENT` con `entryText = "FALTA X 3 RETARDOS"`, y la hora si llegó.
  Cuenta como falta, no como retardo, y no mueve el banco de horas.
- ⚠️ Sin respuesta se conserva, igual que el permiso: la foto de la salida
  reescribe la fila entera.

## El permiso de entrada tarde NO se supone — 15 de diciembre de 2026

Desde 15 minutos tarde es RETARDO, sin tope. Antes, a partir de 30 se guardaba
solo como EXCUSED («con permiso») y descontaba del banco de horas a quien nunca
lo pidió. Lo decidió Adrián por un caso real de 33 minutos.

- EXCUSED solo sale si alguien lo confirma: gerencia contesta en Retool
  (`latePermission` en `/api/admin/capture/attendance`) o hay una solicitud
  ENTRAR_TARDE aprobada. `conPermisoDeEntrada` en `lib/attendance.ts`.
- ⚠️ Sin respuesta se conserva el permiso ya confirmado: registrar la salida por
  foto reescribe la fila entera y, si no, lo borraría.
- El CONTEO no cambió: pasados 30 minutos sigue siendo jornada acordada.

## Role play de venta en Capacitación — 4 de diciembre de 2026

Gerencia observa a alguien del equipo con un cliente --real o actuado-- y marca
qué hizo de una lista fija; queda con puntaje, tres notas y las dos firmas, y se
exporta en PDF con la cara del formato en papel que la tienda ya usaba. Vive en
Clarvex One → Capacitación → «Role play».

- La lista es la del papel de TH San Agustín: 19 puntos en 5 etapas
  (Prechequeo, Inspirar, Comprometer, Entregar, Celebrar), 8 con estrella.
  `lib/role-play.ts`. ⚠️ Los `id` no se renombran nunca: son la llave de cada
  marca guardada.
- ⚠️ **El puntaje es marcados entre 19, SIN pesos.** Las estrellas no valen más:
  comprobado con los cuatro formatos llenos --12, 14, 15 y 16 de 19 dan 63, 74,
  79 y 84 %, lo que imprimió el papel--. Lo calcula el servidor y se GUARDA.
- ⚠️ **Los cortes de color (75 naranja, 90 verde) se dedujeron**, no venían en el
  formato: 63 y 74 salieron en rojo, 79 y 84 en naranja. Dónde empieza el verde
  no se ve en los ejemplos.
- El PDF (`lib/role-play-pdf.ts`) usa Helvetica, que solo sabe Latin-1: todo
  texto escrito por una persona pasa por `latin1()` o `pdf-lib` revienta con
  una comilla tipográfica. Una página por role play; varios salen en un archivo.
- Las firmas son PNG en data URL guardados en la fila (`RolePlay`, migración
  `20261204200000_role_play`). No salen en la lista: solo dentro del PDF.
- Solo GERENTE, SUBGERENTE o admin registran y borran; el resto ve y exporta
  solo los suyos. Nadie se evalúa a sí mismo.

## Migración de Clarvex Escritorio a Retool publicada — 28 de noviembre de 2026

Retool es ya la superficie principal de escritorio para operación gerencial.
La aplicación publicada es `captura-clarvex`, commit `e642fd1`, accesible en
`https://captura.adrianluna.mx/rr/app/captura-clarvex`. Clarvex conserva la
base de datos, las APIs, las reglas de negocio y la PWA/APK móvil. **Venta en
vivo quedó expresamente excluida por decisión del usuario.**

Publicados en Clarvex: `0ac42dc`, `65fc85c`, `d9da1da`, `01d222c` y `953dc81`.
En Retool están Inicio con tendencia/celebraciones, KPIs con análisis,
proyecciones, Excel y Reporte IA, Equipo, Conteos con Dama/marbetes/QR,
Pendientes, Comunicados con imágenes, Solicitudes con cambios de descanso,
Plan del día, Faltantes, Bitácora con comentarios/evidencias, Kudos, Encuestas,
Capacitación, Notificaciones y Mi perfil. Se conservan los módulos anteriores
de captura, horarios, asistencia, kardex, descuentos, uniformes, Cuota Justa,
Ticket electrónico, Traspasos, Tailored Help y Auditoría.

La autorización funciona con sesión normal o `ADMIN_CAPTURE_SECRET`; las
funciones de Retool obtienen la tienda de `requireManagerIdentity`, nunca de un
selector del navegador. Cuando existe, el correo de Retool se vincula con la
cuenta real de Clarvex para auditoría, lecturas, fotos y notificaciones. Las
rutas de conteos y operación no duplican reglas: conteo ciego, tercer conteo,
marbetes, comisiones, saldos, rotación de tareas, inventario y escrituras siguen
en Clarvex. Instrument Sans quedó empaquetada y el contraste secundario corregido.

Validación: 1,950 pruebas, ESLint, TypeScript, build completo y `retool check`.
CI verde en `46088141262`, `46088980874`, `46089881764`, `46090561330` y
`46091649647`; despliegue final `46091993709`. Retool aprobó 69 funciones
nuevas con `retool publish --approve-functions`. Producción responde salud OK
y las nuevas rutas devuelven 401 sin autorización.

**Comisión de Retool corregida después de rechazar el usuario las cifras.** El
cambio `73c5019` quedó retirado: calculaba cada persona y su agregador sumaba
esos importes como si fueran la comisión de gerencia. Además, la API de Retool
trataba a toda gerencia como GERENTE; Adrian es SUBGERENTE y sus recibos
históricos también usaban el porcentaje equivocado. La API ahora recibe actor y
rol desde la identidad de Retool, vincula el correo con el usuario real y calcula
una sola vez sobre la venta total de tienda con `buildCommissionPerson`. Recibo
y proyección usan ese mismo puesto. Noviembre queda cubierto por prueba con base
$1,621,745.62, comisión $14,100.67 y 0.93 %. No cambian reglas ni importes
históricos almacenados. Validación local: 1,952 pruebas, ESLint, TypeScript,
build completo y `retool check`. Publicado en Clarvex `2a908cc`, CI
`46095801541` y despliegue `46096143794`, ambos verdes; Retool `f86d2d2`.
La API real confirmó SUBGERENTE/0.93 % y los recibos de junio a noviembre. Al
verificar, noviembre ya tenía venta nueva de $1,530,765.32 y comisión de
$14,236.12; estos importes cambian con la captura, no son una cuota fija.

**Faltantes y métricas de Comisión, Recibo e Inicio.** La API de Retool agrega
la meta a cada recibo y los escenarios de comisión al 100 % y 115 %, reutilizando
`commissionScenarios`; las personas conservan su puesto y su venta de referencia.
La interfaz muestra cuánto falta para meta y mínimo, sin IVA y con su equivalente
al 16 %, además del avance por asesor y las tasas con dos decimales. El IVA es
solo una conversión visual: no altera ventas, metas ni comisiones. Inicio incorpora
faltantes, ticket promedio, seis indicadores, datos accesibles de la gráfica y
faltante por asesor. Revisión con componentes reales a 1440 y 390 px, sin overflow
ni excepciones. Validación: 1,953 pruebas de Clarvex, 12 de Retool, TypeScript,
ESLint, builds y detector visual. Publicado en Clarvex `e4f30d7`, CI
`46100229963` y despliegue `46100534320`, ambos verdes; Retool `5cb9450`.
La API real confirmó los dos escenarios, las metas de los recibos y los mínimos
y comisiones por asesor con el puesto correcto. Retool `9255ade` deja además
abierto por defecto el detalle de cada asesor en Recibo: venta, meta, mínimo y
faltantes con y sin IVA son visibles sin descubrir el desplegable. El pulido
`756a150` alinea Inicio y Recibo con Clarvex Precision: venta como cifra
principal, paneles blancos consistentes, encabezados sin mayúsculas forzadas y
faltantes alineados. Revisión a 1440/390 px sin overflow ni excepciones. El
ajuste de escritorio `e642fd1` pone Recibo en dos columnas desde XL, amplía la
gráfica, organiza Operación en cuatro columnas y elimina la tarjeta oscura del
agente para conservar una sola superficie clara.

**Migración todavía incompleta:** faltan Checklist, Chat y la administración
completa de plataforma. Falta también la aceptación visual autenticada y las
redirecciones finales de Clarvex Escritorio a Retool. No afirmar todavía que
existe una sola plataforma de escritorio ni redirigir módulos aún no migrados.

## Rediseño PWA publicado — 26 de noviembre de 2026

`c275620` integrado en `main` y desplegado por el workflow oficial
`45782538147`, con CI verde `45782520076` del mismo SHA. Producción activa:
`/home/ubuntu/clarvex/releases/20261126-082549-c275620`, build `mw589d7n`.
Los dos workers están online con cwd/ejecutable de esa release y las 126
migraciones al día.

Validado en CI: 1,942 pruebas, 14 visuales, ESLint, TypeScript y build. Verificado
en producción: salud pública OK, `/mi-dia` redirige a login sin sesión,
`/api/mi-dia` y la ruta nativa responden 401 sin sesión, y ambos workers usan la
release nueva. Mi día incorpora la píldora tipo APK, la tarjeta azul con efectos,
iconos Lucide y movimiento reducido. No se requirió reinstalar la APK.

## «Mi día» como portada de la PWA instalada

«Mi día» es la portada de la APK y de la PWA instalada. El reparto usa
`esAplicacionInstalada()` (`display-mode: standalone` o contenedor nativo); una
pestaña normal conserva `/manager` o `/advisor` como portada, y el kiosco
`/checklist`. Abrir `/mi-dia` directamente en una pestaña sí permite revisar la
experiencia PWA en responsive, sin redirigir a la portada anterior.
La PWA consulta `GET /api/mi-dia` con su sesión habitual. La APK conserva
`GET /api/app/native/my-day` con registro y firma del dispositivo. Ambas rutas
comparten `lib/my-day-data.ts`, sin duplicar las consultas ni los permisos.
Las correcciones de asistencia y la administración de dispositivos siguen
exigiendo la firma nativa y no se ofrecen como acciones disponibles en la PWA.

**El rediseño Revolut es exclusivo de la PWA.** Android vuelve a su interfaz
anterior en `components/my-day/MiDiaNativo.tsx` y `app/login/LoginNativo.tsx`.
Las variantes nuevas viven en `components/my-day/pwa/` y `app/login/LoginPwa.tsx`.
Las rutas `/mi-dia` y `/login` eligen una u otra por plataforma. Los tokens y
componentes compartidos conservan la apariencia nativa bajo
`html[data-surface="papel"]`; no se modificó el proyecto Android ni su diseño.
La implementación quedó publicada con el PR 204, merge `3c3daa3`.

**Login PWA premium centrado, publicado en producción.** La implementación de
`app/login/LoginShell.tsx`, `app/login/login.module.css`,
`app/login/PinStep.tsx`, `app/login/ConfirmStep.tsx` y `app/login/LoginPwa.tsx`
usa una sola tarjeta de máximo 440 px, centrada en ambos ejes y con radio de
16 px, sin columna editorial ni preview. PIN y confirmación usan campos nativos
`type="password"`, `inputMode="numeric"` y `maxLength={4}`, con avance al
cuarto dígito; el teclado del dispositivo sustituye al NumPad. Los componentes
PWA `app/login/NumPad.tsx` y `app/login/PinDots.tsx` fueron retirados. Android
conserva sin cambios `app/login/LoginNativo.tsx` y `app/login/nativo/`.
Todos los pasos fueron probados con autenticación simulada y el recorrido
funciona; las capturas están en `.impeccable/review/` y el recorrido de login
quedó verificado también en producción.

**Navegación PWA tipo APK, publicada en producción.** `components/ui/BarraTelefonoWeb.tsx`
y `.pwa-nav*` en `app/pwa.css` implementan ahora una píldora centrada de ancho
automático, con fondo `card` translúcido, blur de superficie flotante, borde fino,
sombra suave y separación de `12 px + safe-bottom`. Inicio, Ventas, Conteos, Chat
y Más conservan rutas, `kpisEnabled`, kiosco oculto y retorno a Mi día. Plan salió
de la navegación y del catálogo general; su ruta interna se conserva para los
enlaces de Mi día y notificaciones. Cada destino mide 44 × 44 px, usa icono de
20 px, `aria-label` y `aria-current`; el activo combina fondo neutro, tinta e
icono reforzado. `BarraTelefonoApk` y Android no cambiaron.
Validación local: 18 pruebas de accesos/rutas/áreas seguras, ESLint de los archivos
afectados y sonda visual con el CSS real a 360, 400 y 900 px, sin overflow; la
píldora mide 274 × 58 px, con 10 px entre destinos. La CI completa y el build
quedaron verdes antes de publicar `c275620`. Capturas en `.impeccable/review/`:
`nav-mobile-light.png`, `nav-mobile-dark.png` y `nav-desktop.png`.

**Mi día PWA con efectos de la APK, publicado en producción.** La tarjeta
principal de `components/my-day/pwa/ResumenDelDiaPwa.tsx` usa azul `#1458bd`,
texto blanco, `ShineBorder` y `AnimatedNumber`; Tickets y Prendas incorporan
iconos Lucide específicos y cifras animadas. Horarios, Pendientes y Comunicados
usan iconos de calendario, lista y campana. La primera carga puede mostrar
`ClimaIntro` dentro de la tarjeta, con salida breve; `prefers-reduced-motion`
la omite y también detiene los demás recorridos. Android conserva su interfaz.
La revisión con datos simulados cubrió 400/900 px en claro y oscuro, escritorio
y movimiento reducido, sin overflow ni excepciones; el texto secundario al 80 %
sobre azul alcanza 4.86:1. Pasaron 27 pruebas de momentos, accesos, áreas
seguras y reconocimientos, además de ESLint y el detector visual. TypeScript y
build quedaron verdes en CI antes de publicar `c275620`. Capturas:
`.impeccable/review/mi-dia-pwa-light.png`, `mi-dia-pwa-dark.png` y
`mi-dia-pwa-desktop.png`; la presentación está en `mi-dia-pwa-intro.png`.

## Estado funcional y ruta después de APK 1.6 — 17 de septiembre de 2026

La versión vigente es APK 1.6/código 8 con la web del merge `1d08e2c` en la
release `20260918-032158-1d08e2c` y build `mu6e7e6v`. Las capturas del usuario
confirman instalación y apertura reales de «Mi día» en teléfono, incluidos tema
claro/oscuro y los datos de jornada. El pulido web posterior no requiere otra
APK; se recibe al volver a cargar el contenedor con conexión.

### Qué está terminado en 1.6 y cuándo aparece

- «Mi día» es la portada del contenedor Android personal y de la PWA instalada.
  Resume turno, uniforme, asistencia, venta/meta/restante, tickets, prendas,
  plan, pendientes, comunicados y accesos rápidos. El navegador normal conserva
  `/manager` o `/advisor`; el perfil kiosco abre directamente Checklist y recibe
  403 si intenta usar cualquiera de las dos APIs de «Mi día».
- Accesos rápidos muestra Horarios, Pendientes, Comunicados y Conteos para los
  usuarios de la portada. Checklist y Dispositivos aparecen solo cuando la API
  concede capacidad de gerencia: GERENTE, SUBGERENTE o administrador de
  plataforma. Conteos abre `/conteos` y cubre inventario/marbetes existentes.
- «Corregir» permite solicitar un cambio de asistencia con motivo y evidencia
  opcional. Gerencia puede aprobar o rechazar solicitudes de otra persona, ver
  evidencia mediante URL firmada y nunca aprobar la propia.
- Calendario aparece únicamente si el día tiene `start` y `end` exactos y el
  binario expone `CalendarioClarvex`. Una jornada que solo dice «Jornada
  programada» no muestra el botón. Al usarlo se abre el editor del calendario
  del sistema; Clarvex no pide permiso de lectura/escritura del calendario.
- Dispositivos permite a gerencia consultar, revocar y reactivar equipos. Una
  revocación elimina retos/tokens FCM asociados y fuerza cierre de sesión cuando
  el teléfono comprueba su estado.
- Las notificaciones nativas abren la sección relacionada de «Mi día» y el
  recordatorio de turno se deduplica por usuario/día. La copia offline actual es
  solo lectura de la última jornada; no existe todavía una cola de escrituras.

### Funciones existentes que no deben presentarse como novedades 1.7

Las rutas generales `/capacitacion`, `/kudos` y `/soporte` ya existen en la
plataforma. Lo pendiente es convertirlas en experiencias integradas y exclusivas
de APK con los alcances siguientes; su mera existencia no significa que ese
trabajo esté terminado.

### Plan 1.7 — pendiente de implementación

1. Credencial digital con QR verificable y reglas de vigencia.
2. Capacitación dentro de la APK con unidades, preguntas, avance y certificado.
3. Reconocimientos y resumen de objetivos personales dentro de «Mi día».
4. Centro de soporte con folio, evidencia, conversación, estado y tiempo de
   atención.
5. Android Key Attestation del paquete/certificado, con aprobación gerencial
   para equipos incompatibles. Hasta entonces la P-256 registrada demuestra
   posesión de la llave, no procedencia criptográfica de la APK oficial.

### Plan 1.8 — pendiente de implementación

1. Cola persistente y sincronización con WorkManager.
2. Checklist, evidencias, asistencia y soporte con escritura sin conexión y
   resolución explícita de conflictos.
3. Lector nativo de códigos de barras/QR para Conteos.
4. Modo kiosco administrado: lock task, autoarranque y políticas del equipo.
5. Telemetría operativa de salud, almacenamiento, red, cámara, notificaciones y
   última sincronización de los dispositivos.

No afirmar que ocultar componentes con Capacitor vuelve una función segura o
exclusiva por sí sola. La autorización del servidor y la firma del dispositivo
siguen siendo obligatorias; la procedencia oficial requiere la atestación
pendiente.

## Pulido de «Mi día» 1.6 publicado — 17 de septiembre de 2026

El usuario autorizó integrar y publicar el ajuste visual. PR 98 quedó integrado
en plataforma en `1d08e2c`. «Accesos rápidos» sustituye Avisos por Conteos y
abre `/conteos`; el resumen de jornada usa ahora una tarjeta azul marino estable
en tema claro y oscuro, con hora de Monterrey, estado o cuenta regresiva del
turno, venta, meta, restante, tickets y prendas. Los fondos difuminados son
decorativos y respetan la legibilidad del contenido.

Producción web: `/home/ubuntu/clarvex/releases/20260918-032158-1d08e2c`,
build `mu6e7e6v`. El despliegue encontró las 110 migraciones al día. PM2 conservó
las rutas anteriores al recargar, el guion recreó los dos workers y verificó
ambos online en la release nueva; salud pública OK. `/mi-dia` redirige sin sesión
y `/api/app/native/my-day` responde 401 sin autorización. El bundle activo
contiene «Inventario y marbetes».

Validado antes del corte: ESLint de los archivos afectados, 1,456 pruebas sin
fallos ni saltos, TypeScript, build de 77 páginas y revisión visual a 412 px en
tema claro y oscuro, sin desbordamiento. Es un cambio web consumido por el
contenedor 1.6: APK 1.6/código 8, firma, manifiesto y cron no cambiaron, por lo
que no requiere reinstalación.

## APK 1.6 «Mi día» publicada — 17 de septiembre de 2026

Publicación directa autorizada por el usuario. PR 97 de plataforma quedó
integrado en `d9c786c` y PR 6 de Android en `8af890e`, ambos desde
`feat/apk-1.6-mi-dia` y sobre los `main` publicados de 1.5.1.

La portada exclusiva del contenedor Android reúne turno, uniforme, asistencia,
avance, plan, pendientes y comunicados, con una copia local de solo lectura. La
migración `20260917230000_apk_16_attendance_corrections` agrega solicitudes de
corrección y avisos. Gerencia puede aprobar o rechazar solicitudes de otras
personas, abrir evidencia mediante URL firmada y administrar dispositivos. Una
revocación elimina FCM/retos y el teléfono cierra sesión al comprobar su estado.

El cron `/api/cron/shift-reminder` deduplica por usuario/día y quedó instalado
cada 15 minutos con el wrapper autenticado. Las notificaciones abren la sección pertinente de
Mi día. Android sube a 1.6/código 8 y añade `CalendarioClarvex`, un intent al
editor del sistema sin permiso de calendario; la web oculta el botón en APK
anteriores.

Validado: Prisma format/generate/validate, TypeScript, ESLint, 1,456 pruebas sin
fallos ni saltos, build de 77 páginas, revisión visual a 412 px y Gradle
`clean testDebugUnitTest assembleDebug` con 279 tareas. La CI de plataforma
`35283067539` terminó sin ejecutar pasos por el bloqueo conocido de facturación;
los trabajos restantes quedaron saltados.

Producción web: `/home/ubuntu/clarvex/releases/20260918-025201-d9c786c`, build
`mu6d4w57`. Aplicó `20260917230000_apk_16_attendance_corrections` y dejó 110
migraciones al día. Los dos workers están online con cwd/ejecutable de esa
release y salud pública/base OK. El crontab contiene una sola entrada para el
recordatorio; respaldo 600 en
`/home/ubuntu/logs/crontab-before-shift-reminder-20260918-030037Z.txt`. No se
ejecutó manualmente para no enviar avisos reales.

APK 1.6/código 8 publicada a las 03:01:17 UTC en
`compartido/apk/clarvex-8.apk`: 8,074,680 bytes, SHA-256
`5f14380c188cc6ec9ddf4b7c7b1618fa27ed0b9bdd364b16789c31dc711774ee`.
Firma v1/v2 y certificado estable; candidata reproducible en
`D:\Documents\clarvex-entregas\apk-1.6-candidata\clarvex-team-1.6.apk`.
El servidor validó bytes/hash antes de reemplazar el manifiesto y conservó
`version-antes-de-1.6-20260918T030130Z.json`. `versionPublicada()` confirma
versión, bytes y hash; versión, descarga y rutas nativas siguen en 401 sin
sesión. Las capturas posteriores del usuario confirman instalación y apertura
reales de «Mi día» 1.6. La vinculación P-256 todavía no equivale a Android Key
Attestation.

## Vinculación de dispositivo y APK 1.5.1 publicadas — 17 de septiembre de 2026

Publicación directa autorizada por el usuario. PR 96 de plataforma integrado en
`e219e51` y PR 5 de Android en `afff75b`. GitHub Actions volvió a terminar antes
de ejecutar pasos por el bloqueo de facturación; se usaron las validaciones
locales completas y el despliegue versionado.

Android añade `DispositivoClarvex`: genera una llave EC P-256 no exportable en
Android Keystore, conserva un UUID privado de instalación, firma texto bajo
demanda y reporta diagnóstico de Android, equipo, WebView, red, hora automática,
almacenamiento, cámara y notificaciones. El plugin se registra antes de crear el
puente y el manifiesto declara `ACCESS_NETWORK_STATE`.

Plataforma añade la migración aditiva
`20260917010000_native_device_identity`, modelos `NativeDevice` y
`NativeDeviceChallenge`, asociación opcional de `DeviceToken`, alta auditada y
retos de dos minutos/un solo uso. `requireNativeDevice()` firma método, ruta con
consulta, SHA-256 del cuerpo, timestamp y nonce. FCM usa la firma cuando el APK
ofrece identidad y conserva compatibilidad con APK anteriores. `/diagnostico`
muestra el estado y prueba el recorrido completo. El kiosco solo abre las rutas
nativas y FCM adicionales; sus demás restricciones siguen vigentes.

Límite que no se debe sobreafirmar: esto prueba posesión de la llave registrada,
pero el primer alta todavía no prueba que la llave provenga de la APK oficial.
Antes de tratarlo como exclusividad criptográfica falta Android Key Attestation
del paquete/certificado o aprobación gerencial para equipos sin atestación. El
plan quedó corregido para llamarlo vinculación de dispositivo.

Producción web: `/home/ubuntu/clarvex/releases/20260917-164858-e219e51`,
build `mu5rld7z`. Aplicó la migración aditiva y dejó 109 migraciones al día. Los
dos workers están online con cwd/ejecutable de la release nueva, salud pública
OK y chunks activos con `clarvex-native-v1`.

APK 1.5.1/código 7 publicada a las 21:42:34 UTC en
`compartido/apk/clarvex-7.apk`: 8,073,678 bytes, SHA-256
`208284830469c723f07902deffbe84e5d64aecdf4557ff8575c50964308c0b17`.
Firma v1/v2 y certificado idéntico a 1.5. La candidata reproducible está en
`D:\Documents\clarvex-entregas\apk-1.5.1-candidata\clarvex-team-1.5.1.apk`.
Se conservaron `clarvex-6.apk`, la release anterior y el respaldo
`version-antes-de-1.5.1-20260917T214234Z.json`. `versionPublicada()` confirma
versión, tamaño y hash; versión/descarga y rutas nativas continúan en 401 sin sesión.

Validación: Prisma format/generate/validate, TypeScript, ESLint, 1,450 pruebas
sin fallos ni saltos, build local y build de servidor de 75 páginas, Gradle
aislado limpio con 279 tareas, firma/paquete/versión/manifiesto y `git diff
--check`. El usuario confirmó el 17 de septiembre la aceptación en el teléfono
real después de actualizar: cámara, escáner, galería, flujo de varias páginas,
notificaciones y operación general funcionan correctamente. APK 1.5.1 queda
aceptada; el siguiente incremento es atestación y control de dispositivos.

## APK 1.5 y checklist nativo publicados — 16 de septiembre de 2026

Publicación directa autorizada expresamente por el usuario. PR 95 de plataforma
integrado en `0114dbc` y PR 4 de Android en `56ea499`; los cambios funcionales
corresponden a `f54266c` y `bedb870`. GitHub Actions volvió a terminar antes de
ejecutar trabajos por el bloqueo de facturación, así que se usó la validación
local completa y el procedimiento versionado del servidor.

El checklist rediseñado se activa solo dentro de Android y mantiene la interfaz
web anterior. Incluye progreso, Apertura/Cierre, siguiente tarea, una sola acción
principal y completadas plegables. El plugin ML Kit escanea hasta 25 páginas y
usa la cámara estándar como fallback. FCM abre únicamente rutas internas. Android
desactiva backup/transferencia y el actualizador valida host HTTPS, 50 MiB,
paquete, versión superior y certificado.

Candidata firmada desde el commit Android exacto:
`D:\Documents\clarvex-entregas\apk-1.5-candidata\clarvex-team-1.5.apk`.
Versión 1.5/código 6, 8,070,306 bytes, SHA-256
`0856b2ebadc2be1b3fb97c2ce124f5a52ab4ae55de30afb253280b9b7468fc67`.
Firma v1/v2 y certificado idéntico a 1.4; DEX y manifiesto contienen escáner,
cámara, FCM y reglas de no respaldo.

Web activa: `/home/ubuntu/clarvex/releases/20260917-051701-0114dbc`, build
`mu52vi3x`. El despliegue encontró 108 migraciones al día y ninguna pendiente;
PM2 conservó las rutas anteriores al recargar, el guion recreó los dos workers y
verificó ambos online en la release nueva. Salud pública OK y chunks publicados
con `data-native-checklist` y `ScannerDocumentos`.

APK 1.5/código 6 publicada a las 05:26:10 UTC en `compartido/apk/clarvex-6.apk`.
SHA-256 `0856b2ebadc2be1b3fb97c2ce124f5a52ab4ae55de30afb253280b9b7468fc67`,
8,070,306 bytes. Se validó el archivo remoto antes de reemplazar atómicamente el
manifiesto; se conservaron la APK 1.4 y el respaldo
`version-antes-de-1.5-20260917T052610Z.json`. `versionPublicada()` devuelve 1.5,
tamaño y hash correctos; versión y descarga continúan en 401 sin sesión.

Verificado antes del corte: 1,442 pruebas web, TypeScript, ESLint, build aislado
de 75 páginas, revisión visual móvil sin overflow/excepciones, Gradle completo,
firma v1/v2 y certificado idéntico a 1.4. La aceptación física quedó cubierta
con la actualización posterior a 1.5.1: el usuario confirmó cámara, escáner,
galería, varias páginas y operación general. No presentar la ocultación por
Capacitor como exclusividad de seguridad; la atestación del alta sigue como
incremento posterior del plan.

## Asistencia AXO y recordatorios operativos publicados — 16 de septiembre de 2026

Power Automate quedó descartado con evidencia real: la cuenta de tienda recibe
el código 707 «Operación prohibida / Acceso no autorizado al CDB» y AXO no dará
acceso de propietario o colaborador. No intentar leer respuestas ni automatizar
el navegador de Microsoft Forms.

PR 94 integrado en `c31929e`. Clarvex prepara la lista del día
en el orden gerente/subgerente/asesores, muestra entrada real cuando ya existe,
abre el Forms oficial de la tienda y guarda una confirmación diaria de gerencia
en `ReportDelivery` con auditoría. La interfaz aclara que Microsoft conserva la
respuesta oficial y que Clarvex solo registra la declaración de envío.

La migración aditiva `20260916190000_operational_checklist_reminders` agrega el
enlace por tienda, el interruptor de energía y el tipo de notificación. Configura
solo `clarvex-demo-store` —TH SAN AGUSTIN real— con el enlace recibido. Avisos de
asistencia: 10:30 y 10:50 si continúa pendiente, límite 11:00. Aviso de energía:
12:15 lunes/miércoles/viernes, límite 13:00; si existe un punto con «energ» y ya
está marcado, no avisa. Todos deduplican por usuario/tienda/día.

Publicación directa autorizada por el usuario porque GitHub Actions volvió a
terminar sin ejecutar pasos por el bloqueo de facturación. El guion usado desde
la versión activa tiene el mismo SHA-256 que el extraído de `c31929e`. Producción:
`/home/ubuntu/clarvex/releases/20260917-040301-c31929e`, build `mu508d4l`.
Aplicó la migración nueva —108 al día—, recreó los dos workers cuando PM2 conservó
el cwd anterior y verificó ambos online en la ruta nueva y salud pública 200.

El crontab de `ubuntu` quedó con 10:30 y 10:50 diarios para asistencia, y 12:15
lunes/miércoles/viernes para energía, todos en hora de Monterrey. Usa el wrapper
privado `compartido/bin/cron-authenticated-post.sh`, que obtiene `CRON_SECRET`
en tiempo de ejecución; no se copió el secreto al crontab. Respaldo 600:
`/home/ubuntu/logs/crontab-before-operational-reminders-20260917-041129.txt`.
No se ejecutaron los crons manualmente para evitar notificaciones reales.

Verificado después del corte: Forms de `clarvex-demo-store` configurado en el
host de Microsoft, energía activa, rutas sin autorización en 401 y ambos workers
con cwd/ejecutable nuevos. Antes del despliegue pasaron Prisma schema/generate,
TypeScript, ESLint completo, 1,441 pruebas sin fallos ni saltos y build de 75
páginas. El APK no cambió. Falta comprobar la tarjeta y la confirmación con una
sesión real de gerencia, y observar la primera entrega programada.

## Cámara del kiosko y APK 1.4 publicadas — 16 de septiembre de 2026

Publicación directa autorizada expresamente por el usuario, con Actions aún
bloqueado por facturación. PR 93 web integrado en `aa59f6c` y PR 3 Android en
`088ec24`; sus árboles coinciden con los validados (`5722221` y `1da79fd`).
Web activa: `/home/ubuntu/clarvex/releases/20260916-053857-aa59f6c`, build
`mu3o7v1q`. PM2 conservó la ruta vieja al recargar; el guion lo detectó y
recreó ambos workers. Verificados los dos online con cwd/ejecutable nuevos,
salud pública OK y hash del chunk de checklist servido por HTTPS, con ambas
entradas de cámara `image/*`.

APK 1.4/código 5 publicada el 16 a las 13:37 UTC en `compartido/apk/clarvex-5.apk`.
Firma idéntica a la APK 1.3 descargada del servidor; hash
`48b1780afa73e17e5cd8491d3cd82ce980fd2e18571b5180c3745ef179640d98`,
7,880,747 bytes. Se subió/verificó el binario antes de reemplazar atómicamente
`version.json`, conservando la APK 1.3 y respaldo del manifiesto. La función
real `versionPublicada()` lee 1.4 y el hash correcto. Versionado y descarga
siguen devolviendo 401 sin sesión/token.

Antes del despliegue: 1,437 pruebas sin fallos ni saltos, TypeScript y ESLint
completos, build aislado de 75 páginas y 71 simulaciones de deploy aprobadas.
Sin cambios de esquema: 107 migraciones al día y ninguna aplicada. La CI de
GitHub y las pruebas con PostgreSQL efímero no se ejecutaron en esta publicación;
no se cambiaron workflows ni facturación. Falta instalar/aceptar 1.4 y probar
cámara/escaneo/galería en el teléfono real. Las secciones siguientes describen
el estado previo a esta publicación.

## APK 1.4 compilada localmente — continuación del 15 de septiembre de 2026

El bloqueo de Actions no impide compilar en este equipo. Se encontró la firma
estable en la carpeta privada de Clarvex del caché de Claude y se comprobó que
su certificado coincide con `assetlinks.json` local y de producción. No se
rotaron claves ni se guardaron contraseñas en Git o en la entrega.

APK generada desde el SHA Android `1da79fd93b99be6bd36d763fefbead069e007cd9`,
en copia aislada, con Java 21 y SDK Android 35 bajo `D:\Apps\clarvex-android`.
Entrega: `D:\Documents\clarvex-entregas\apk-1.4\clarvex-team-1.4.apk`.
SHA-256: `48b1780afa73e17e5cd8491d3cd82ce980fd2e18571b5180c3745ef179640d98`.
Verificados firma APK v1/v2, paquete, versión 1.4/código 5, consulta
IMAGE_CAPTURE y componentes Firebase dentro del binario. Pasaron 29 pruebas
web relacionadas. Es la variante debug firmada con la llave propia, igual al
workflow actual. Falta publicación web/APK y prueba física de cámara; no hubo
merge, push, deploy ni cambios en el servidor. Procedimiento local en
`D:\Documents\clarvex-movil\docs\compilar-local.md`.

## Cámara del kiosko y APK 1.4 — 15 de septiembre de 2026

Arreglo en `fix/kiosko-camara-apk`: el escaneo solicita `image/*`, que es el
tipo exacto que Capacitor reconoce para captura. La galería conserva su entrada
separada. El kiosko puede hacer GET a `/api/app/version` con sesión; otras APIs
y métodos mantienen sus restricciones. La APK de `clarvex-movil` añade la
consulta IMAGE_CAPTURE y sube a versionCode 5 / 1.4. No se requieren migraciones.

Cambios subidos para revisión: PR 93 de clarvex-platform y PR 3 de clarvex-movil.
Verificado localmente: 28 pruebas pertinentes, TypeScript completo, ESLint de los
archivos afectados, XML y diff sin errores. Actions no inició los trabajos por
pagos fallidos o límite de gasto de GitHub, tanto CI como compilación Android.
No es una prueba fallida: no hubo ejecución. No se cambió facturación ni se
omitió la puerta de CI. Sin merge, deploy ni APK nueva publicada; el servidor
sigue ofreciendo 1.3. Pendientes compilación firmada, certificado, publicación
y comprobación de cámara en el teléfono tras desbloquear Actions.

## Lector del POS: relectura e historial privado — 6 de septiembre de 2026

Cambio en `fix/pos-devoluciones-relectura`, basado en `7616c87` de la rama
de notificaciones, implementado en `d449347`. El usuario autorizó subir la rama
y crear el PR para revisión; CI pendiente, sin merge ni deploy. Las fotos recibidas muestran el
rechazo, no el reporte original completo: no se puede confirmar qué columna
se transcribió mal ni modificar la fórmula de devoluciones a partir de ellas.

Se comprobó un fallo del flujo: `readPosReport` aceptaba el primer JSON con forma
válida; la API rechazaba después sus cuentas sin activar otra lectura. Ahora
comprueba también `posCaptureRows` antes de elegir un resultado. Una lectura
inconsistente pasa al siguiente lector, o a una segunda lectura con Bedrock si
es el único configurado. Ambos reciben el mapa de columnas y conservan los
signos de netos y promedios. No se reconstruyen importes ni se relajan tolerancias.

Los 55 segundos incluyen ahora Bedrock y Gemini, con tiempo restante por intento.
Un reporte de varios días se rechaza directamente; no se insiste para cambiar
sus fechas. Tras agotar intentos se pide el original y la API no devuelve prellenado.

El usuario autorizó además guardar futuros rechazos y hacer commit del arreglo.
La API de captura conserva el original, su SHA-256, intentos de IA y causa del
rechazo en una carpeta privada fuera del checkout y las releases. Devuelve un
folio solo si el archivo quedó guardado. Una lectura correcta no se archiva.
No se puede recuperar con esto el reporte anterior que no se conservó.

Consulta por `/api/admin/pos-diagnostics`, con sesión real de administrador de
plataforma; no admite el secreto de captura ni sesiones demo. Caducidad de acceso
a siete días, máximo 100 casos/128 MiB; limpieza al guardar y guion de purga local
para programar al publicar. Originales como adjuntos, sin caché ni URLs públicas.
Ruta predeterminada: `~/.local/share/clarvex/pos-diagnostics`, del usuario de PM2.
No hay migraciones, cambios de fórmulas, permisos de Retool ni servicios nuevos.

Verificado: 103 pruebas pertinentes con Node 22.23.1, proveedores/sesiones
simulados y archivos temporales; TypeScript completo sin emisión e incremental,
ESLint de los archivos afectados. Siete regresiones de relectura fallaban antes
del arreglo. Build aislado aprobado: 73 páginas, configuración ficticia y red
externa bloqueada. La preparación de publicación se detalla en CLAUDE.md.
Pendiente comprobar el PDF/captura original del caso reportado y validar CI antes
de integrar o desplegar. No se leyeron `.env`
reales ni se invocaron lectores remotos, bases, Retool o producción.

## Correcciones tras la revisión — 5 de septiembre de 2026, publicación autorizada

Rama `fix/auditoria-cierre-septiembre`, basada en `8bc44f5`. El usuario pidió
arreglar los cinco fallos reproducidos y ampliar la cobertura de aislamiento.
El usuario autorizó commit y push de esta rama para revisión. La integración
queda pendiente de CI; no se autorizó merge ni deploy en esta publicación.

- Slack confirma la creación únicamente cuando termina el COMMIT. Si falla,
  relee el registro y responde 503 sin actualizar Slack cuando no hay confirmación
  persistida. Seis pruebas ejecutan el handler real con Prisma/Slack simulados.
- Deploy verifica número, estado, cwd y ejecutable de TODOS los workers de PM2,
  tanto tras reload como tras recrearlos. Solo después cambia el puntero. Fallos
  de activación, escritura del estado o persistencia de PM2 vuelven por rollback.
- Restauración usa `docker create` y conserva su ID; nunca borra ni reutiliza un
  contenedor anterior. Ya NO existe `RESTAURAR_FORZAR`. Sin red ni puertos; un
  código no cero de pg_restore invalida la prueba, aunque no haya texto de error.
  Restaura en una transacción y comprueba recuentos con psql estricto.
- Los insights comparan solo periodos equivalentes con captura completa en AMBOS
  lados. Metas, acumulados, calendario, centavos y comisiones conservan sus reglas.
- La suite HTTP añade KPIs, cuotas, kardex, archivos XLSX y rechazo de sesiones
  personales en endpoints reservados al backend. El paso de CI bloquea conexiones
  TCP externas en Node y usa fuentes simuladas para no descargar Google Fonts.

Verificado: 1,213 pruebas unitarias, TypeScript, ESLint sin avisos, YAML de ambos
workflows, sintaxis shell, simulación deploy 48/48 y restauración 23/23. Build
con Node 22.23.1 aprobado en una copia temporal del mismo disco, sin `.env`, con
configuración ficticia, red externa bloqueada y CSS de fuentes simulado. Generó
73 páginas; solo quedó el aviso conocido de Sentry/OpenTelemetry. La prueba no
certifica la apariencia de la fuente ni el funcionamiento con servicios reales.

**Pendiente antes de fusionar o desplegar:** ejecutar CI con PostgreSQL efímero. Las 10
pruebas HTTP ampliadas (16 junto a las seis de fixtures) NO se ejecutaron aquí:
no había Docker ni PostgreSQL aislado disponible en las ubicaciones comprobadas.
No se usó otra base ni se ejecutaron seed, backups, restauraciones o mensajes
reales. La identidad del enlace firmado de Slack sigue siendo explícitamente
no verificada; no se activó Interactivity ni se cambió Retool. Detalle en CLAUDE.md.

> El resto de este archivo son pautas de diseño y de arranque, y siguen
> vigentes. Esta primera sección es **el estado real del proyecto hoy** y va en
> español porque es el idioma de `CLAUDE.md`, que es la fuente operativa.

---

# 🔴 EN QUÉ ESTAMOS AHORA — 3 de septiembre de 2026

## La mudanza terminó; ahora se está quitando trabajo manual

Producción es **`team.clarvex.tech`** sobre AWS desde el 24 de agosto, y
**Vultr se apagó el 27** tras tres días congelado como camino de vuelta. Lo que
se hace desde entonces es otra cosa: recortar lo que la tienda teclea a mano.

⚠️ **Apagado no es destruido: Vultr sigue cobrando** hasta que se destruya la
instancia. Al hacerlo, borrar la alarma `clarvex-caido-vultr` —silenciada, no
eliminada— y subir la alerta de presupuesto de $20, que se quedó corta en cuanto
EC2 corre a tiempo completo.

## Buzón local sin ventana de PowerShell - 4 de septiembre de 2026

La tarea de Windows `Mover buzon a la nube` sigue activa cada cinco minutos.
Sus ejecuciones coincidían con el destello de consola reportado por el usuario.
Se cambió solo su acción: `wscript.exe //B //Nologo` abre
`scripts/mover-buzon-a-nube.vbs`, que ejecuta el mismo `.ps1` oculto desde el
arranque, espera a que termine y devuelve su código de salida. No se cambió la
lógica de movimiento, ni se desactivó la tarea.

La configuración anterior se respaldó fuera de Git en
`%LOCALAPPDATA%\Clarvex\task-backups\Mover-buzon-20260904-215045.xml`.
Se compararon principal, disparadores y ajustes antes/después: sin cambios.
`-Instalar` actualiza ahora solo la acción si la tarea ya existe, conservando
permisos y horario. `tests/mover-buzon-a-nube.test.ps1` aprobó 11 comprobaciones
con carpetas temporales: simulación, transferencia por hash, no sobrescritura,
metadatos de Syncthing y errores propagados al registro/resultado de la tarea.
No se movieron archivos reales para probar, no hubo deploy ni cambios en AWS.
El cambio local de Windows ya está aplicado; los archivos quedan sin commit/push.

## Auditoría de septiembre: publicada y CI desbloqueada

La rama `fix/auditoria-2026-09` se fusionó en `9059b68`. Al retomar el trabajo
interrumpido el 4 de septiembre, `main` y `origin/main` estaban limpios en
`232c6e3`. La revisión inicial solo consultó GitHub y el repositorio local.
Detalle completo en `CLAUDE.md`, sección «Auditoría corregida».

Estado y pendientes:

1. **El workflow ya usa versiones.** `232c6e3` cambió `deploy.yml` para extraer
   `scripts/deploy-release.sh` del SHA aprobado mediante `git show`. Ese commit
   registra el corte manual previo, PM2 y una comprobación de un chunk nuevo;
   esta continuación NO volvió a verificar ni modificar el servidor. No repetir
   la preparación ni usar el guion antiguo suponiendo que el corte sigue pendiente.

2. **La integración quedó desbloqueada.** La corrida
   `33936300502` necesitaba consentimiento explícito. `232c6e3` añadió
   `ALLOW_INTEGRATION_TEST_DATABASE=true` únicamente al Postgres efímero de CI,
   pero `33936867892` falló de nuevo: `tests/helpers.ts` confundía la
   `DATABASE_URL` de pruebas con producción cuando no había `.env`.
   La corrección `a29776f` elimina ese fallback, no las guardas: mantiene la
   comparación contra `.env`, consentimiento, nombre de base, host y comprobación
   de usuarios/tiendas sintéticos antes del borrado. Las pruebas unitarias ahora
   simulan los archivos de entorno sin leer los reales. Publicada con autorización
   expresa del usuario, la CI `33940676897` aprobó todos los trabajos del mismo SHA,
   incluidas migraciones, seed y seis pruebas de integración. No hubo deploy.

3. ⚠️ **La confirmación de Slack pasa a dos clics.** El enlace del botón sigue
   funcionando, pero ahora abre una pantalla de confirmación en vez de marcar al
   abrirse. Si se quiere un solo clic CON identidad real, hay que activar
   Interactivity en la app de Slack apuntando a
   `/api/webhooks/slack/actions` — decisión externa, no aplicada.

4. El monitor y el respaldo se leen entre ellos por
   `/home/ubuntu/logs/backup-estado.json`. Hasta que el respaldo corra una vez
   con el código nuevo, el monitor dirá que no existe ese fichero. Es correcto:
   está diciendo la verdad.

La auditoría previa registró TypeScript, ESLint, 1190 pruebas, build y simulación
de despliegue 25/25. Esta continuación verificó **1195 pruebas unitarias**, incluidas
13 de seguridad con regresión rojo/verde, TypeScript sin emisión e incremental
desactivado, ESLint completo sin avisos y `git diff --check`. Tras autorizar el
usuario el push SIN desplegar, la CI de `a29776f` aprobó **1195 pruebas unitarias,
6 de integración y 10 de pantallas públicas**, además de tipos, lint, build,
dependencias, secretos, scripts y puerta final `CI`. Las migraciones y el seed
solo corrieron en el Postgres efímero del runner, no en una base local o existente.
Evidencia: https://github.com/CLARVEX-TEAM/clarvex-platform/actions/runs/33940676897

La publicación incluyó el arreglo, sus pruebas y ambos documentos; no cambió
código de aplicación, workflows, AWS, Retool, Slack ni producción. Queda como
mantenimiento futuro el aviso no bloqueante de GitHub sobre el runtime de las
Actions fijadas (checkout/setup-node); no se actualizaron en este arreglo.

## Segunda ronda de la auditoría — 4 de septiembre de 2026

Siete hallazgos más, corregidos y publicados con autorización expresa del
usuario. Commits `fd4d569` (el lanzador del buzón), `8732f5b` (los hallazgos) y
`31a90fb` (el apagado del servidor de pruebas), en `main` por push normal y sin
tocar historial. **NO se desplegó**: el workflow de Deploy sigue siendo manual y
no se ejecutó; no se tocaron AWS, Retool, Slack ni producción.

CI verde en la corrida `33948101043`, con las **11 pruebas de integración
ejecutadas y ninguna saltada** —las 5 de aislamiento por API entre ellas—,
1203 unitarias, tipos, lint, build, pantallas públicas, dependencias, secretos y
las dos simulaciones de shell (33 y 17).
Evidencia: https://github.com/CLARVEX-TEAM/clarvex-platform/actions/runs/33948101043

Lo que hay que saber para no deshacerlo:

1. **El despliegue tenía UNA puerta de vuelta atrás y hacían falta dos.** Un
   `pm2 reload` o un `pm2 start` fallidos mataban `deploy-release.sh` por `set -e`
   con el puntero de versión YA cambiado: el estado decía que la versión nueva
   estaba activa y nadie revertía. Ahora `activar()` devuelve un código y los dos
   fallos —«PM2 no pudo servirla» y «no responde sana»— salen por `volver_atras`.

2. **El `ack` de Slack confirmaba sin haber guardado.** El `catch` de la
   transacción trataba cualquier error como una carrera perdida; con la base
   caída respondía «Revisado», marcaba el mensaje en Slack y no dejaba rastro en
   la auditoría. Ahora se RELEE el registro y, si no está, se responde 503 y
   Slack no se toca.

3. **Un respaldo fallido conservaba el estado del éxito anterior.** `escribirEstado`
   solo corría al terminar bien, así que el monitor seguía viendo «ok» hasta
   cumplirse las 26 horas. Ahora también se escribe al fallar, y con lo que de
   verdad se sabe de cada destino.

4. **La restauración aislada borraba por nombre y seguía tras los errores.**
   Ahora etiqueta sus contenedores (`clarvex-restauracion=1`), se detiene si el
   nombre lo ocupa uno ajeno —`RESTAURAR_FORZAR=1` para saltárselo— y cuenta los
   errores reales de `pg_restore` separándolos de los inocuos de `--clean`. Sale
   en 1 si hay errores o si la base restaurada queda sin tablas, usuarios o tiendas.

5. ⚠️ **Una fila con SOLO la meta no es captura.** Guardar Cuota Justa escribe la
   meta diaria de toda la semana con la venta en cero, y el agente las contaba
   como días capturados: daba el mes por completo el lunes y avisaba de atraso
   comparando ceros contra metas reales. `tieneCaptura()` en
   `lib/retool-store-agent.ts` es la regla; los insights juzgan ahora contra la
   meta de los días TRANSCURRIDOS, como ya hacía la anomalía de ritmo.

6. **Las pruebas de aislamiento no tocaban las APIs.** `tests/integracion/aislamiento-api.test.ts`
   levanta la aplicación real, entra con el PIN de la gerencia y pide datos por
   HTTP. Comprobado que se pone en rojo: retirando el `storeId` de `/api/app-data`
   fallan dos de sus cinco pruebas.

7. **El README recomendaba el despliegue viejo**, construyendo sobre el
   directorio que se está sirviendo y en la ruta del servidor apagado.

⚠️ **La primera corrida se colgó 19 minutos con las cinco pruebas ya en verde.**
`next dev` bifurca: matar al hijo dejaba vivo al nieto `next-server` sosteniendo
las tuberías, y el ejecutor no terminaba. Arreglado en `31a90fb` --salida a
fichero y muerte del grupo en POSIX--; el paso lleva ahora su propio
`timeout-minutes`. El trabajo pasó de agotar 20 minutos a tardar 1 min 22 s.

⚠️ **Las dos simulaciones ya corren en CI**, dentro del trabajo `operativos`:
`tests/deploy-release.sim.sh` (33 comprobaciones) y la nueva
`tests/restaurar-aislado.sim.sh` (17). Antes existían y no las ejecutaba nadie.
Las dos aceptan `SIM_GUION` para correrse contra otra copia del guion, que es
como se comprueba que saben ponerse en rojo.

## Lo que se construyó del 26 de agosto al 3 de septiembre

Todo por el bot de Telegram en **chat privado**, y todo con el mismo patrón: el
bot propone o resume, la persona confirma, y el servidor no se cree nada de lo
que llega. Detalle completo en `CLAUDE.md`, sección «Captura por Telegram».

- **Pase de lista.** `asistencia` → «sin novedad» marca a cada quien según su
  horario y solo se nombra la excepción. ⚠️ No decide estados ni pisa lo ya
  capturado.
- **El lector del POS empareja por cualquier parte del nombre**, con tolerancia
  a una errata. Antes solo miraba el apellido por prefijo y una venta real se
  quedó sin cargar.
- **Reporte fotográfico semanal.** Las fotos van al bot y devuelve el `.pptx`
  armado. Desde el 28, además, **reconoce a qué zona va cada foto** sin pie:
  13 de 13 en la prueba más dura que se le pudo montar.
- **Días de devolución en el POS.** El reporte del 27 se rechazaba culpando a la
  nitidez de la captura; el fallo era un suelo de cero en el esquema y el signo
  de la columna de descuento, que se invierte al devolverse una prenda rebajada.
- **Centavos en Retool.** Cuota Justa y el escritorio redondeaban a pesos, así
  que una columna de metas no sumaba su total. El dato siempre los tuvo.
- **Guardar Cuota Justa en Retool.** La UI podía enseñar 100 % porque completaba
  desde `live.days`, pero el payload mandaba `percentages` incompleto y el
  backend rechazaba días como `2026-09-04` con suma 60 %. Ahora Retool guarda
  porcentajes completos desde `live.days` y `quotaDirty` compara de forma
  semántica, no con `JSON.stringify`.
- **Excel de Cuota Justa.** Los bloques diarios son celdas combinadas: mínimo,
  fecha y WhatsApp se escriben solo en la columna izquierda (`D`, `F`, `H`, ...).
  Escribir también `E/G/I/...` rompe las sumas del export.
- **Export RDV lleno desde plantilla corporativa.** Se agregó
  `templates/rdv.xlsx` como plantilla saneada —sin nombres, ventas ni caches del
  archivo recibido— y el backend `GET /api/admin/capture/kpis/export`. Retool
  puede pedirlo con `format=base64` igual que Kardex/Cuota Justa. El llenado usa
  el calendario RDV real de Clarvex (`reconstructRdvWeek` + `buildRetailMonths`),
  conserva fórmulas/estilos por escritura quirúrgica con JSZip y abre en
  «Diario de ventas». Solo escribe datos que existen en `Kpi`: meta, venta sin
  IVA, tickets, unidades, tráfico, ticket electrónico semanal y Orkestra. Open
  Pay, PayPal, devoluciones y bonos/incidencias quedan vacíos porque Clarvex no
  tiene todavía una fuente real para esos campos. Validado con TypeScript,
  ESLint, `pnpm test` y `pnpm build`; no se publicó a producción ni Retool.
- **Centro operativo en Slack.** `sendOpsAlert` sigue avisando por n8n, pero si
  existe `SLACK_OPS_CHANNEL` también publica con el bot de Slack y botones:
  marcar revisado, abrir Auditoría en Retool y abrir Clarvex. Las acciones
  entran por `/api/webhooks/slack/actions`, verificadas con
  `SLACK_SIGNING_SECRET`, y se guardan en `AuditLog` como
  `slack.ops.ack/approve/reject`. El click interactivo no llegó desde Slack en
  la prueba real, así que desde `1100480` el botón de revisión también lleva una
  URL firmada a `/api/webhooks/slack/ack`: registra `AuditLog`, ejecuta
  `chat.update` y quita el botón de revisión aunque Interactivity no esté bien
  configurado. Prueba verificada: mensaje `1788055213.563919` quedó `[OK]` y
  solo con «Abrir auditoría» / «Abrir Clarvex». Canal activo en producción:
  `#clarvex-alertas` = `C0BQFQM6CHX`; `SLACK_OPS_CHANNEL` ya quedó configurado,
  PM2 reiniciado y mensaje de prueba aceptado por Slack.
- **Auditoría privada en Retool.** Nueva ruta `/auditoria`, visible solo con
  metadata `platformAdmin=true` (o `role=PLATFORM_ADMIN`) y también para la
  cuenta administrativa `contacto@clarvex.adrianluna.mx`. La función backend de
  Retool añade `X-Clarvex-Platform-Admin: true` y Clarvex rechaza cualquier
  llamada sin ese encabezado aunque traiga `ADMIN_CAPTURE_SECRET`. La cuenta
  operativa `jhernandezl2c@gmail.com` sigue siendo `SUBGERENTE` y no debe entrar
  a Auditoría.
- **Auditoría asistida y permisos.** `/auditoria` ahora recibe de Clarvex una
  revisión semántica de accesos (`accessReview`) y un brief determinístico
  (`assistantBrief`) listo para Retool Agents o Slack. Marca admins de
  plataforma, usuarios activos con correo inventado, bajas con correo real y
  gerencia sin login reciente. No ejecuta bajas ni cambios de rol: solo propone
  hallazgos con guardrails. Desplegado en Clarvex `7ed0959`; Retool funcional
  `95eed8b`, post-publicación `93c5a5e`. Smoke real del endpoint: 18 usuarios,
  4 tiendas y 7 hallazgos.
- **Agente de tienda en Inicio.** Inicio ahora muestra un panel «Agente de
  tienda» para gerencia/subgerencia, cerrado a su propia tienda porque Retool
  sigue resolviendo `storeId` desde la metadata segura con
  `requireManagerIdentity`. Clarvex devuelve `storeAudit` dentro de
  `/api/admin/retool/dashboard`: revisa captura atrasada, tráfico faltante,
  venta diaria baja, horario vacío, metas faltantes, incidencias de asistencia,
  pendientes altos, solicitudes, kardex abierto y Cuota Justa en borrador. No
  cambia nada; recomienda dónde corregir. Desplegado en Clarvex `b2cbebf`;
  Retool funcional `36fd1d2`, post-publicación `7888efa`. Smoke real: TH SAN
  AGUSTIN devolvió `storeAudit.storeName=TH SAN AGUSTIN`, estado `review` y 3
  anomalías.
- **Barra superior de Retool compacta.** Con Kardex, Ticket electrónico y
  Auditoría, meter todas las rutas visibles hacía una barra ancha y torpe en
  laptop. `frontend/components/AppNav.tsx` deja visibles las rutas frecuentes
  —Inicio, Horarios, Asistencia y KPIs— y manda Cuota justa, Descuentos, Kardex,
  Ticket electrónico y Auditoría a un menú `Más` que muestra el módulo activo
  cuando corresponde. Publicado en Retool el 29 de agosto: commit funcional
  `6b24b2e`, post-publicación `f7d16b6`.
- **Guardrails de costo AWS.** Se agregó `scripts/aws-cost-guardrails.ps1`: crea
  o actualiza un Budget mensual bruto antes de créditos (`IncludeCredit=false`)
  y Cost Anomaly Detection por servicio. Aplicado el 29 de agosto: Budget
  `clarvex-aws-activate-guardrail` en 120 USD/mes, notificaciones 50 % actual,
  80 % forecast y 100 % actual, más suscripción diaria de anomalías a 5 USD.
  Costo agosto al corte: 7.8213174535 USD de uso bruto, créditos -7.821317433
  USD, neto prácticamente 0.
- **Perfil profesional de GitHub.** Se creó el repo público
  `CLARVEX-TEAM/.github` antes de mover el repo principal: commit
  `98a9a9f`, perfil público en `https://github.com/CLARVEX-TEAM`, README de
  organización, logo horizontal, icono, `SECURITY.md`, `CONTRIBUTING.md`,
  plantilla de PR y templates de issues. La organización quedó con descripción
  pública y website `https://clarvex.tech`; email y ubicación siguen vacíos.
- **Repo principal transferido a la organización.** El 2 de septiembre GitHub
  Support ya había confirmado la purga de refs sensibles y la verificación final
  dio `SAFE TO TRANSFER`: `POST_RESTORE_BEFORE_RECOVERY.dump` no existe en el
  working tree, no está tracked, no aparece como blob alcanzable y el blob viejo
  `fade9777bc408d9b6f4c4f177f7c632c8e30c686` devuelve 404 en GitHub. Se movió
  con la API oficial (`202 Accepted`) de `jhernandezl2c-hash/app` a
  `CLARVEX-TEAM/clarvex-platform`, privado, `main`, commit
  `92344942a5091db8c89d6431d157ffaace86fab3`. El `origin` local ahora es
  `git@github.com:CLARVEX-TEAM/clarvex-platform.git`. No se tocó código,
  historial, AWS ni producción. Después se retiró el deploy key `Vps`; solo
  queda `Clarvex aws`, verificado y read-only. Se conservaron los environments
  `Preview` y `Production`, issues/projects/wiki y los colaboradores directos;
  `edsomo94` quedó como outside collaborator con permiso read. Actions heredó
  la política restringida de la organización.
- **GitHub endurecido hasta el techo de Free.** CI fija todas las Actions a SHA,
  revisa dependencias con OSV y busca secretos nuevos con TruffleHog 3.97.4 en
  modo offline, además del control específico de llaves y dumps. Dependabot
  tiene graph, alerts, actualizaciones de seguridad y versiones; no hace
  auto-merge. El deploy sigue siendo manual, pero ahora espera la CI verde del
  mismo SHA, entrega a SSM ese commit exacto y aborta si `main` cambia mientras
  espera. OIDC solo existe en el job posterior al preflight. No se desplegó al
  aplicar este hardening. La invitación pendiente de `esoriamontes@gmail.com`
  se canceló; `jhernandezl2c-hash` sigue como único owner y `edsomo94` conserva
  read directo. Branch protection, required checks, aprobación de Production,
  CodeQL y Secret Protection nativos siguen fuera por el plan, no por una
  configuración olvidada.
- **Las alertas técnicas se mudaron a Slack.** Infraestructura, Mercado Pago,
  auditoría del kardex y Uptime Kuma. ⚠️ **Las fotos del equipo NO**: siguen en
  el grupo de Telegram porque once de dieciocho usuarios tienen correo
  inventado y no se les puede invitar a Slack. Ver `CLAUDE.md`, sección «Fotos a
  Telegram y alertas a Slack».
- **El chat de Clarvex tiene espejo en Slack**, en los dos sentidos y con las
  fotos incluidas: el grupo de la tienda en `#tienda-san-agustin` y cada chat
  directo en su propio canal privado. El equipo **no necesita cuenta de Slack**
  — lo permite `chat:write.customize`, que deja publicar con el nombre de cada
  quien. Detalle en `CLAUDE.md`, «Espejo del chat con Slack».
  ⚠️ Los directos solo se reflejan si quien los lee **es una de las dos
  personas**, comprobado contra `ChatMember`: en la tienda hay un chat entre dos
  asesoras en el que la gerencia no participa.

## Lo que queda

- **Destruir la instancia de Vultr** (ver arriba: sigue cobrando).
- **Borrar el usuario IAM `clarvex-bedrock`** y pasar la app al rol de
  instancia. ⚠️ Ahora esa llave sirve a **dos** funciones, no una: el lector del
  POS y el reconocimiento de zonas del visual. Al cambiar al rol hay que probar
  las dos.
- **El remitente de correo** sigue sin definir.
- **Registrar Slack Interactivity** apuntando a
  `https://team.clarvex.tech/api/webhooks/slack/actions` si aún no está en la
  app de Slack. Sin eso los mensajes llegan, pero los botones no vuelven a
  Clarvex.
- **Hilos operativos reales.** Hoy «hilo operativo» significa una alerta de
  Slack con botones para abrir Auditoría/Clarvex y marcar revisado. Falta crear
  una entidad propia de caso/hilo con responsable, estado, comentarios y cierre,
  para que las anomalías de Inicio o Auditoría puedan abrir seguimiento sin
  perderse en Slack.
- **Kopia no está vigilado**: respalda `D:\Nube` cada hora a R2 y nadie se
  entera si deja de hacerlo.
- **Política de asistencia por tienda**: `TOLERANCE_MINUTES`, `CUTOFF_MINUTES` y
  los horarios por omisión viven en constantes y deberían estar en `Store`.
- **Canal por tienda** para las fotos de evidencia, antes de que GUESS Galerías
  empiece a capturar.
- **Revisar GitHub Team solo cuando haga falta otro escritor.** Con el repo
  privado en Free no existen branch protection, required checks, CODEOWNERS
  efectivo ni aprobación obligatoria de Production. Hoy el único escritor es
  el owner; antes de dar write a otra persona hay que contratar Team o aceptar
  explícitamente que `main` no puede protegerse.

---

# 📕 Cómo se llegó aquí — el corte a AWS, 24 y 25 de agosto de 2026

## Producción vive en AWS

El corte se hizo la noche del **24 de agosto**, entre las 21:30 y las 22:51.
Producción es **`team.clarvex.tech`** sobre EC2; Vultr quedó encendido pero
**congelado** —PM2 parado y crontab vacío— como camino de vuelta.

Se verificó con uso real, no con comprobaciones sintéticas: login, registro de
huella en el dominio nuevo, el panel de Retool pintando datos y una captura de
KPIs que escribió 51 filas en la base nueva.

La base se movió entera: **71 tablas y 17,488 filas, idénticas al origen**,
comparadas tabla por tabla antes de abrir la app.

## Lo que salió mal, porque es lo que enseña

**Retool no se mueve con el DNS.** Sus tres recursos apuntan al servidor por
configuración propia. Al cortar, las lecturas seguían funcionando —el túnel
entraba a un Postgres que sigue vivo en Vultr— así que las pantallas pintaban
datos **congelados en el tiempo**, mientras las escrituras devolvían 404. Media
hora de captura rota antes de detectarlo. Está en `CORTE-AWS.md`, fase 3b.

**Un `.env` no se reescribe con un filtro de lista blanca.** Un `^[A-Z_]+=`
descartó las once variables con dígito en el nombre —las cinco de `R2_*` y las
seis de respaldos— y la comprobación de paridad usaba el mismo patrón, así que
confirmaba que todo estaba bien. Salió por `r2: fail` en el chequeo profundo.
Ver la memoria `regex-de-variables-come-digitos`.

**El certificado cubría cinco dominios.** Al sacar tres de internet hubo que
reemitirlo: si no, la renovación de octubre habría fallado **para los cinco**,
llevándose por delante la pantalla de mudanza y el webhook de fotos.

## Lo que se cerró el 25 de agosto

- **Puerto 22 cerrado a la IP de casa.** Se conservan los tres rangos de Retool,
  que son imprescindibles: por ahí entra el túnel de la captura.
- **Vaultwarden, Portainer y Uptime Kuma salieron de internet.** Ahora se sirven
  con `tailscale serve` y solo se alcanzan desde la red privada.
- **Respaldo de la nube personal** con Kopia a R2, con restauración probada
  comparando hash por hash. No es parte de Clarvex, pero comparte infraestructura.
- **`CRON_SECRET` rotado** durante el corte, escribiendo `.env` y crontab en la
  misma operación.

## Lo que quedaba entonces, y en qué acabó

- ~~**Apagar Vultr.**~~ Hecho el 27 de agosto, tras comprobar las dos cosas que
  lo habrían hecho irreversible: que ningún DNS apuntara allí y que no hubiera
  datos que solo existieran en esa máquina. **Sigue cobrando hasta destruirla.**
- **Borrar el usuario IAM `clarvex-bedrock`** — abierto, y ahora con dos
  funciones colgando de él.
- **El remitente de correo** — abierto.

---

# ✅ FASE ANTERIOR, YA CERRADA — 14 de agosto de 2026

> El reemplazo del RDV por captura propia en Retool. Se completó y sigue en
> servicio; lo que hay debajo es el registro de cómo se hizo y por qué, no
> trabajo pendiente.


## Qué pasó

El **11 de agosto de 2026, sobre las 17:00 de Monterrey**, Grupo Axo deshabilitó
los enlaces de compartir anónimos en su tenant de SharePoint. **Cinco de las seis
fuentes de datos cayeron a la vez**, todas en la misma corrida del cron:

| Tienda | Fuentes caídas |
|---|---|
| TH San Agustín | KPIS, HORARIOS, DESCUENTOS_POS, ASISTENCIA |
| GUESS Galerías | HORARIOS |

Error en `SyncLog`: *«El link devolvió una página web, no un Excel»* — SharePoint
sirve la página de «enlace deshabilitado» en lugar del XLSX.

**Sobrevivió `GUESS / KPIS`**, la única fuente que no lee un enlace de Axo: pasa
por un flujo de Power Automate que copia el archivo a un OneDrive nuestro. Ver
la memoria `integracion-microsoft-sharepoint`.

## Qué se quiere lograr

**Que la app deje de depender de archivos de Excel ajenos.** En vez de leer
hojas del SharePoint de Axo, la operación se captura en la propia plataforma.

El punto clave para entender el alcance: **la app ya es dueña de las tablas y de
toda la lógica encima** (`Kpi`, `Schedule`, `Attendance`, comisiones, calendario
retail, KPIs, reportes). Excel solo aportaba **las filas**. Así que esto NO es
reescribir la app: es **sustituir el parser por un formulario**. Todo lo que
consume esos datos se queda igual.

## Arquitectura elegida: acceso directo a Retool

```
Gerente abre https://captura.adrianluna.mx
  → inicia sesión directamente en Retool con su invitación individual
  → Retool abre la app publicada «Captura Clarvex»
  → atributos seguros del usuario fijan storeId, storeName y role
  → sus funciones POSTean a /api/admin/capture/*
  → validación + reglas de negocio + escritura en la base
```

Retool pinta la interfaz; **la lógica de negocio vive en este repo**. Se descartó
que Retool escribiera SQL directo: se saltaría el calendario retail, el
`weekNumber`, el patrón de fila ancla y el filtro del usuario kiosko, y eso
corrompe en silencio.

Los gerentes y subgerentes entran como **usuarios internos invitados** de la
organización de Retool. Cada persona tiene su cuenta individual y Retool le
envía un enlace para crear su contraseña; el administrador configura antes su
grupo, tienda y cargo. También pueden usar **Sign in with Google** si su correo
lo admite. `External Apps` permanece desactivado: no usar el flujo de usuarios
externos para esta operación.

⚠️ **Hallazgo del 13 de agosto:** «Captura Clarvex» fue creada con el **nuevo App
Builder** de Retool (proyecto de código con `/frontend` y `/backend`), no como
una **Classic app**. Retool documenta que las apps del nuevo builder **todavía
no admiten incrustación en sitios o aplicaciones externas**. El endpoint
clásico acepta el UUID y devuelve 200, pero la URL firmada termina en una
pantalla blanca.

Esto se reprodujo fuera de Clarvex: una URL firmada nueva se abrió directamente
en el navegador, llegó a
`/embedded/authed/b6ebeac8-95fd-11f1-a579-b33e5e6ede64/page1`, cargó el shell de
Retool sin errores de consola y dejó `App Body` vacío. Por tanto, **no es CSP,
certificado, iframe ni sandbox de Clarvex**.

**Decisión tomada el 13 de agosto:** se descarta la incrustación, no Retool. Los
usuarios internos invitados entrarán directamente al dominio personalizado. Así
se conservan las pantallas del nuevo App Builder y no hay que
reconstruirlas como Classic app ni como formularios nativos de Clarvex.

## Dónde vamos

| Fuente | Endpoint | Pantalla Retool nuevo builder |
|---|---|---|
| HORARIOS | ✅ `/api/admin/capture/schedules` | ✅ guardado confirmado desde la cuenta operativa con el parche `0.0.3` |
| ASISTENCIA | ✅ `/api/admin/capture/attendance` | ✅ prueba completa desde cuenta operativa hasta la base de Clarvex |
| KPIS | ✅ `/api/admin/capture/kpis` | ✅ guardado confirmado desde la cuenta operativa; parche `0.0.3` aclara los acumulados |
| DESCUENTOS_POS | ✅ `/api/admin/capture/discounts` | ✅ guardado confirmado desde la cuenta operativa con el parche `0.0.4` |
| TICKET_ELECTRONICO | ✅ `/api/admin/capture/electronic-tickets` | ✅ lectura y escritura probadas; publicado en Retool `0.0.7` |

**El reemplazo del RDV está construido y validado**: los cinco endpoints, las
cinco pantallas de captura y el tráfico de tienda dentro de KPIs. Los atributos seguros de
usuario (`storeId`, `storeName` y `role`) ya están creados en Retool sin valor
predeterminado. La cuenta operativa de TH San Agustín ya validó las cuatro
capturas originales y Ticket electrónico de extremo a extremo. La app ya está
abierta; falta terminar de invitar a los gerentes/subgerentes restantes y
comprobar su aislamiento por tienda.

El dominio personalizado **`captura.adrianluna.mx` ya está operativo** con
certificado de Let's Encrypt, y `RETOOL_ORG_URL` apunta a él.
`POST /api/embed-url/external-user` responde 200 con verificación TLS estricta.

Lo que costó llegar ahí, por si vuelve a pasar (ticket **#00121648**):

- La emisión del certificado tardó **casi un día**, muy por encima de los «unos
  minutos» que promete la documentación. Su soporte confirmó **hasta 24 horas**.
- Durante ese tiempo el host sirve el *Kubernetes Ingress Controller Fake
  Certificate*: la validación aparece en verde y la emisión va aparte y lenta.
  **Palomita verde no significa certificado listo.**
- ⚠️ **No tocar el dominio mientras esté pendiente.** Eliminarlo y volver a
  añadirlo reinicia el ciclo, y Retool tarda minutos en liberar el hueco (el
  plan admite un único dominio personalizado).
- `curl -k` es la forma de comprobar que todo lo demás está bien antes de que
  emita: si devuelve 200 con `embedUrl`, token, grupo y app son correctos y solo
  falta el certificado.


### 🔔 Alarma de captura — sustituye a `sync-alert`

`sync-alert` quedó como no-op al retirar los Excel de Axo, y el crontab se
quedó **sin ninguna alarma de frescura**. El riesgo no se fue con los enlaces:
cambió de forma y a peor. Antes fallaba una máquina; ahora depende de que una
persona capture cada día, y un olvido **no produce ningún error** — solo KPIs
quietos y decisiones tomadas sobre datos viejos.

`POST /api/cron/capture-alert`, a diario a las **18:00 UTC (12:00 Monterrey)**:
al mediodía la captura del día anterior ya debería estar hecha y aún queda
jornada para ponerse al día.

- Reutiliza el criterio de `lib/sync-freshness` —mismo margen de días, mismo
  trato a las fechas futuras— para que «congelado» signifique lo mismo antes y
  después de la migración.
- Solo tiendas con `kpisEnabled`; un aviso por persona y día
  (`DailyNotificationLog`, tipo `CAPTURE_STALE`).
- Distingue dos casos: una tienda que capturaba y **dejó** de hacerlo es un
  olvido y se avisa; una que **nunca** capturó es una puesta en marcha
  incompleta y no se avisa a diario, porque gerencia no puede arreglarlo desde
  la pantalla de captura.

En su primera corrida (15 de agosto) detectó **GUESS Galerías con 3 días sin
capturar** y avisó a sus dos gerentes. Respaldo del crontab previo en
`/root/crontab.backup-20260815`.

### Lo que hace especial a `KPIS`

Solo acepta datos **crudos**: meta, venta, tickets y piezas. Todo lo demás se
deriva, y ahí está lo que un `INSERT` externo se saltaría:

- `upt` y `avgTicket` salen de la propia fila. Guardan **0** cuando no hay
  tickets —no `null`— porque son NO nulables y es lo que hace `ratio()` en el
  importador. Mostrar «—» es cosa de `lib/kpi-view.ts`, no del dato guardado.
- **`ranking` es la posición de ESE DÍA** frente a las compañeras: capturar a una
  cambia el puesto de todas, así que se recalcula la fecha completa.
- **`monthlySales` / `monthlyGoal` son acumulados**: capturar un día mueve el
  acumulado de todos los días de ese mes para esa persona.

La respuesta `monthsRecalculated` no cuenta meses calendario distintos: cuenta
pares **persona-mes** recalculados. Si se capturan cuatro colaboradores del mismo
mes, el valor correcto es `4`. Desde el parche Retool `0.0.3` la interfaz lo
muestra como **«Acumulados mensuales»** y aclara «Uno por colaborador del mes
capturado»; no se cambió el cálculo ni el contrato del endpoint.

`monthlyGoal` pasa a ser la **suma de las metas diarias**. El importador prefería
la meta TTLS de la hoja cuando existía, pero esa hoja es justo lo que se deja de
leer.

El **tráfico de tienda** viaja aparte de `entries`, en su propio array por fecha,
porque no es un dato de persona. Se escribe en la fila de **cada** asesor de ese
día junto con su conversión.

Repetirlo parece redundante y no lo es: `aggregateStoreTraffic` toma el **máximo
por fecha**, no la suma, justamente para no multiplicarlo por el número de
personas. Guardarlo en una sola fila dejaría al resto sin conversión.

La conversión es `null` sin tráfico, **no cero**: sin visitantes no significa
«entró gente y no compró nadie», significa que no se sabe. `Kpi.conversion` sí
es nulable, a diferencia de `upt` y `avgTicket`.

### Lo que hace especial a `DESCUENTOS_POS`

La numeración del RDV no se muestra como una semana ISO lunes-domingo. Para la
captura, la semana retail es **domingo-sábado** y su número sale de
`lib/calendario-retail.ts` (en 2026 coincidía con el ISO; en 2027 ya no). Ejemplo verificado: **semana 32 de 2026 = 9
al 15 de agosto**; la semana 33 = 16 al 22 de agosto. El parche Retool `0.0.4`
corrigió la pantalla de Descuentos, que antes mostraba erróneamente 3–9 de
agosto. La conversión se hace en UTC para evitar desplazamientos por zona
horaria y no modifica el `weekNumber` enviado al endpoint.

El margen consolidado de tienda, tanto semanal como mensual, es **ponderado**:
se suman primero `discountAmount` y `grossSales` de todas las personas y semanas
incluidas, y después se calcula `(descuento total / venta bruta total) × 100`.
Nunca se promedian porcentajes individuales. Como los importes semanales viven
solo en la fila ancla, al sumar un mes retail cada semana se cuenta una sola vez.

**No crea filas propias.** El margen es semanal y `Kpi` es diaria, así que se
escribe en la **primera fila de la semana** (patrón de fila ancla) y en el resto
queda `null`. Repetirlo en los siete días multiplicaría por siete cualquier suma.

Se agrupa por **`weekNumber`, nunca por `weekStart`**: en esta tabla `weekStart`
vale lo mismo que `date` en cada fila, así que agrupar por él daría una «semana»
por día.

Si no existen KPIs de esa semana **no se inventa una fila**: se devuelve 200 con
la lista en `weeksWithoutKpis`. Crear un `Kpi` vacío solo para colgar un
descuento falsearía venta y metas.

⚠️ **El margen es un TECHO, no una meta**: pasarse es malo, así que el semáforo
va al revés que en el resto (verde si es BAJO). `isCeiling()` en
`lib/kpi-view.ts` es quien lo distingue.

**Orden obligatorio: KPIS antes que DESCUENTOS_POS.** El margen DTO no crea filas
propias: busca los `Kpi` de esa semana y escribe los totales en la primera
(patrón de fila ancla, `lib/data-source-sync.ts:749-779`). Sin filas de KPI no
tiene dónde escribir.

⚠️ **`KPIS` es la pieza delicada.** Toca `commissionAmount`, `commissionPercent`
y `commissionMinimum`, más los derivados `upt`, `avgTicket` y `conversion`.
`CLAUDE.md` marca la lógica de comisiones como intocable sin aprobación
explícita, y su modo de fallo no es un error rojo: es una comisión mal pagada
que nadie detecta hasta la quincena. **No apurarla.**

## Estado de la app: ABIERTA

Clarvex se reabrió el **13 de agosto de 2026**. `MAINTENANCE_MODE=0` en el
`.env` del VPS; las dos instancias PM2 quedaron `online`, `/api/health`
respondió `status=ok` y una visita sin sesión a `/manager` llegó a `/login` sin
la pantalla de mantenimiento. Después de verificarlo se envió la notificación
de reapertura a **19 usuarios activos**.

Si se vuelve a activar mantenimiento, atraviesan la ventana: `/api/health`, los
`platformAdmin`, el **usuario kiosko** (el checklist de tienda es operación
diaria), `/login` + `/api/auth/*` y las rutas de captura.

⚠️ **Solo un usuario tiene `platformAdmin`**: Adrian (102259). Salida de
emergencia por SSH:

```bash
ssh clarvex-aws "cd /home/ubuntu/clarvex-app && sed -i 's/^MAINTENANCE_MODE=.*/MAINTENANCE_MODE=0/' .env && pm2 restart clarvex-team --update-env"
```

⚠️ Esta línea decía `ssh clarvex` y `/root/clarvex-app`: el servidor **viejo**,
que está apagado desde el 27 de agosto de 2026. Es una salida de emergencia, así
que descubrir la ruta equivocada justo cuando hace falta es el peor momento.

### Reapertura ejecutada — 13 de agosto de 2026

El paquete de comunicación de salida quedó desplegado y activado:

- `components/WhatsNewModal.tsx` usa la clave de lanzamiento
  `clarvex-whatsnew-2026-08-captura-propia`, por lo que se mostrará una vez a
  cada usuario al volver a entrar;
- explica que el cambio nació porque Grupo Axo modificó el acceso a los archivos
  compartidos, presenta la integración de Retool mediante su programa para
  startups y reconoce que temporalmente habrá doble captura;
- a `GERENTE` y `SUBGERENTE` les muestra **Conocer la nueva captura**, que abre
  directamente
  `https://captura.adrianluna.mx/rr/app/captura-clarvex`;
- asesores solo ven **Entrar a Clarvex**; el kiosko y la ventana de mantenimiento
  están excluidos del aviso;
- la difusión push fue enviada a 19 usuarios activos:
  - título: `Clarvex vuelve a estar disponible`;
  - cuerpo: `Estrenamos una captura propia para reducir la dependencia de archivos externos. Abre Clarvex y descubre el cambio.`;
  - URL: `/`.

La apertura siguió este orden: (1) cambiar a `MAINTENANCE_MODE=0`, (2) recargar
las dos instancias PM2, (3) comprobar `/api/health`, (4) verificar el acceso sin
sesión hasta `/login` y (5) enviar la difusión por `POST /api/cron/broadcast`.

## Variables de entorno del VPS

```env
ADMIN_CAPTURE_SECRET=   # ✅ configurada — autoriza la escritura de operación
RETOOL_API_TOKEN=       # ✅ configurada — scope ÚNICO "Retool Embed"
RETOOL_ORG_URL=         # ✅ https://captura.adrianluna.mx — el dominio propio,
                        #    obligatorio para la API de incrustación
RETOOL_APP_UUID=        # ✅ b6ebeac8-95fd-11f1-a579-b33e5e6ede64
RETOOL_EMBED_GROUP_ID=  # ✅ 6998583  (grupo «captura tiendas»)
```

Si falta alguna, `/escritorio/captura` responde **503 nombrando cuál**. Es
deliberado: un 500 genérico obligaría a adivinar.

## Accesos: usuarios internos invitados con acceso directo

Las gerentes y subgerentes tienen una cuenta interna individual de Retool, pero
no la crean desde cero: el administrador las invita, asigna grupo y atributos,
y Retool les manda un enlace de una semana para elegir contraseña. Nunca
compartir contraseñas ni crear una cuenta común por tienda: se perdería
auditoría y control de bajas. `External Apps` debe permanecer desactivado.

Entran directamente a `https://captura.adrianluna.mx`. El flujo embebido de
`/escritorio/captura` y `/api/retool/embed-url` queda como implementación
obsoleta y no debe usarse para operación; puede retirarse cuando la prueba
directa quede aprobada.

### 🟡 Pendiente activo (13 ago 2026)

Dominio, TLS, token, grupo y generación de URL están correctos:

- DNS ✅ — `CNAME captura → custom-domain.retool.com`.
- Certificado ✅ — Let's Encrypt válido.
- `RETOOL_ORG_URL` ✅ — `https://captura.adrianluna.mx`.
- `POST /api/embed-url/external-user` ✅ — devuelve 200 y una URL de un solo uso.
- CSP de Clarvex ✅ — permite `frame-src https://captura.adrianluna.mx`.

El endpoint y el SDK de Embed son para **Classic apps**; la app creada es del
**nuevo App Builder**, cuya documentación lista «Embedded apps in external
websites or applications» como funcionalidad aún no soportada. No seguir
modificando CSP, `frame-ancestors`, Cloudflare ni el `sandbox`: ya quedaron
descartados por la prueba directa.

Ya no bloquea la salida porque se eligió acceso directo.

Estado de acceso verificado el 13 de agosto:

- ✅ atributos `storeId`, `storeName` y `role` creados como `String`, sin valor
  predeterminado para que una identidad incompleta falle de forma cerrada;
- ✅ grupo `captura tiendas` limitado a **Use** sobre «Captura Clarvex»;
- ✅ recursos limitados a **Use** sobre `Clarvex API (captura)` y
  `Clarvex producción (solo lectura + 3 columnas)`;
- ✅ sin acceso del grupo a «Diagnóstico de datos» ni «Panel Administración
  Tiendas»;
- ✅ `All Users` no concede acceso a ninguna app ni recurso, así que la
  membresía automática de los usuarios internos no amplía sus permisos;
- ✅ en el rol global `All Users` se desactivaron `Use Assist with Build and Ask
  mode`, `View Assist` y `Build apps in the AI-powered app builder`; los
  usuarios de tienda ya no pueden crear apps, recursos, workflows ni agentes
  después de renovar su sesión;
- ✅ `External Apps` permanece desactivado.
- ✅ «Captura Clarvex» se republicó como parche `0.0.2`, fijado en **Always
  publish latest changes**; el enlace limpio
  `https://captura.adrianluna.mx/rr/app/captura-clarvex` abre la app sin la
  pantalla de republicación y carga `TH SAN AGUSTIN` desde la identidad.
- ✅ en `captura tiendas` → **Additional**, la **Landing page** quedó fijada en
  «Captura Clarvex». Al iniciar sesión, los miembros del grupo deben entrar
  directamente a la captura en vez de quedarse en el inicio general de Retool.
  La raíz `https://captura.adrianluna.mx` sigue siendo la página general si
  alguien la abre manualmente; para accesos y marcadores usar la URL de la app.

Las cinco pantallas de captura ya fueron probadas desde la cuenta operativa. Lo pendiente
es:

1. invitar al resto y asignar sus tres atributos de identidad;
2. comprobar que cada invitación aceptada abre únicamente su propia tienda;
3. validar la fase 1 publicada con las siguientes cuentas invitadas;
4. continuar la migración gradual del resto del escritorio. Clarvex seguirá
   siendo la API, base de datos, motor de reglas, PWA de asesores, kiosko y
   panel privado de Adrian.

### Migración del panel gerencial a Retool — fase 1 publicada

La migración comenzó el 13 de agosto. No es un reemplazo del backend: Retool
solo presenta la interfaz y Clarvex conserva identidad, permisos, PostgreSQL y
reglas de negocio.

- En Clarvex se desplegó `GET /api/admin/retool/dashboard?storeId=...`, protegido
  con `ADMIN_CAPTURE_SECRET`. Es de solo lectura y devuelve un contrato pequeño
  con tienda, fecha, mes retail, venta/meta de hoy y mes, tráfico, operación,
  ranking y bandeja de atención.
- La tienda sigue saliendo de `requireManagerIdentity` en el backend de Retool;
  no existe selector ni se acepta una tienda elegida por el navegador.
- El cálculo vive en `lib/retool-manager-dashboard.ts`; divisor cero devuelve
  `null` para que la interfaz muestre `—`, nunca un cero inventado.
- Commits de Clarvex: `5dfad9f` (endpoint y pruebas) y `644c694` (lista exacta
  del middleware). Ambos están en `main`, desplegados; build limpio, 686 pruebas
  aprobadas, dos procesos PM2 `online` y `/api/health` correcto.
- Retool tiene el borrador `ccf83f9`: agrega **Inicio** como ruta predeterminada,
  renombra la cabecera a **Panel Gerencial Clarvex**, conserva Horarios,
  Asistencia, KPIs y Descuentos, y añade resumen diario/mensual, indicadores,
  ranking y una cola combinada de atención. Incluye skeleton, estado sin datos,
  error visible con reintento, actualización manual y formato `es-MX`.
- La función de Retool se probó contra producción después del despliegue y
  recibió `ok: true` con el contrato real completo. La compilación del borrador
  quedó limpia.
- La API ya entrega `photoUrl` en ranking e incidencias. Como el bucket R2 es
  privado, desde `b500065` esas fotos salen como URLs firmadas temporales; no se
  debe volver a entregar la URL `*.r2.dev` cruda porque Retool recibe 401.
- El borrador Retool `5ada430` usa fotos reales con `object-cover` y fallback de
  iniciales solo cuando la foto es nula o falla. Se verificaron cuatro elementos
  `img` reales en el preview, todos con `complete=true` y `naturalWidth>0`;
  Itzel conserva iniciales porque no tiene foto registrada.
- El borrador `d7d2e22` corrige la navegación responsive. La cabecera es el único
  elemento liquid-glass; por debajo de ~1100 px usa título completo en la primera
  fila y navegación horizontal en la segunda, sin recortar «Descuentos». En
  anchos suficientes vuelve a una sola fila. Compilación limpia.
- **Publicado el 13 de agosto como parche Retool `0.0.5`.** La URL pública
  `https://captura.adrianluna.mx/rr/app/captura-clarvex` ya abre Inicio con el
  panel gerencial, la navegación liquid-glass responsive y las fotos reales.
  Después de publicar se probaron las cinco rutas (Inicio, Horarios, Asistencia,
  KPIs y Descuentos) y las cuatro imágenes firmadas cargaron con
  `complete=true` y `naturalWidth>0`. Itzel conserva el fallback esperado.

### Parche Retool `0.0.6`: contraste y selector de tema

La captura publicada por Adrian mostró un defecto real en modo claro: la clase
`bg-[#0B0C0F]/72` del contenedor glass no produjo color en el CSS compilado y
la cabecera quedó transparente, aunque su título seguía blanco. No era un
problema del navegador ni del dominio.

La corrección se publicó el 13 de agosto como parche Retool **`0.0.6`**:

- `frontend/components/AppNav.tsx` usa fondos RGBA explícitos: blanco al 84 %
  en claro y `#0B0C0F` al 86 % en oscuro, con borde, sombra y contraste propios
  de cada tema. El glass continúa limitado a la navegación.
- Añade un botón visible sol/luna, fuera del carrusel de navegación, con área
  táctil de 44 px en pantallas estrechas, etiquetas accesibles en español y
  estados de foco, hover y movimiento reducido.
- `frontend/theme/themeToggle.ts` conserva la elección en `localStorage` con la
  clave `clarvex-capture-theme`, sincroniza la clase `dark` y `color-scheme`, y
  respeta el tema que Retool ya tenga cuando el usuario todavía no ha elegido.
- `frontend/App.tsx` aplica la preferencia antes de pintar para evitar un
  destello del tema contrario.
- Se verificaron Inicio, Horarios, Asistencia, KPIs y Descuentos tanto en claro
  como en oscuro. La barra dejó de ser transparente en ambos modos y el tema
  oscuro persistió después de recargar la vista previa.
- No se tocaron funciones de captura, rutas, identidad ni reglas de negocio.

Retool confirmó funciones aprobadas y ausencia de conflictos antes de publicar.
Después se abrió la URL pública, donde aparecieron las cinco rutas y el botón
de tema. En producción se midió el fondo oscuro como
`rgba(11, 12, 15, 0.86)` y, tras usar el botón real, el fondo claro como
`rgba(255, 255, 255, 0.84)`, título `rgb(15, 23, 42)`, clase `dark` ausente y
`color-scheme: light`. La preferencia de prueba se devolvió a oscuro.

### Kardex de inventario — fase 1 en el repo (16 de agosto de 2026)

Nace de una necesidad de la operación, no de la migración: la tienda lleva a
mano un kardex con traspasos de entrada y salida (a otras tiendas y a CEDIS),
recepción de mercancía, devoluciones de cliente y venta diaria. La captura va en
Retool y lo visual en Clarvex, igual que el resto.

**El diseño en una línea: la existencia NO se guarda, se calcula.**

```
teórico = inventario inicial
        + recepciones + traspasos de entrada + devoluciones de cliente
        − ventas − traspasos de salida
        ± ajustes
```

**Validado contra el kardex real de la tienda** (`KARDEX TOMMY SAN AGUSTIN 1RA
RONDA 2026.xlsx`, revisado el 16 de agosto). Su aritmética es idéntica:

```
6430 (inventario 18 feb) + 8220 recepción + 23 traspasos recibidos
     − 5275 ventas netas − 2039 traspasos enviados − 0 SFS  =  7359 teórico ✅
```

Hay una prueba en el repo que reproduce esos números exactos, para que el
cálculo no se aleje del que ya saben leer. Sus «ventas netas» son brutas menos
devoluciones (5372 − 97); aquí entran por separado y dan lo mismo.

Decisiones que costaron conversación y no hay que deshacer:

- **El kardex va por RONDAS**, como el Excel. Cada inventario cierra la ronda en
  curso y abre la siguiente con las piezas recién contadas. Dentro de una ronda
  la base **no se toca jamás**: corregirla a media ronda reescribe la existencia
  teórica de todos los días de golpe. Una sola ronda abierta por tienda,
  garantizado por índice único parcial (`closedAt IS NULL`) creado a mano en la
  migración — el chequeo en código no basta con dos instancias de PM2.
- **Cerrar una ronda NO abre la siguiente.** El conteo de cierre suele ajustarse
  en los días posteriores al inventario; encadenarlas dejaría la base nueva
  clavada en una cifra provisional.
- **Para absorber una diferencia ya investigada se registra un `AJUSTE`**, con
  motivo obligatorio. Nunca automático: es la diferencia entre una merma
  explicada y una desaparecida.
- **La venta del día NO se captura.** Sale de las piezas que ya están en `Kpi`.
  Contrapartida: si un día no se capturan KPIs, el kardex cree que la mercancía
  sigue en piso — por eso importa la alarma de captura. Se agrega con
  `PERSON_WHERE`, que excluye al usuario del kiosko.
- **Las devoluciones de cliente SÍ se capturan.** El POS da las piezas vendidas
  brutas y desglosadas por asesor, y las devoluciones aparte a nivel tienda; al
  llegar por caminos distintos no hay doble conteo. Confirmado por Adrian.
- ⚠️ **El día del inventario SÍ entra en la ronda.** Movimientos y ventas usan
  el mismo criterio (`date >= startDate`). **RGIS cuenta antes de que la tienda
  abra**, así que lo de ese día ocurre después del conteo. Lo confirma su propio
  kardex: «Último Inventario» = 18 de febrero, y la primera fila de la hoja
  Ventas es de ese mismo 18 de febrero.
  Se construyó al revés (`> startDate`) y se descubrió al capturar el primer
  movimiento real: la interfaz lo rechazaba por ser del mismo día que la
  apertura. Los dos cortes tienen que moverse juntos: si uno acepta el día del
  conteo y el otro no, ese día se cuenta dos veces o se pierde entero.
- **`quantity` siempre positivo**; el signo lo pone el tipo (`signedQuantity`).
- **SFS (Ship From Store) es una salida propia**, no un traspaso. Lo llevan
  separado en su archivo; esta ronda salió en 0 pero la hoja existe.
- **Sobrantes y faltantes NO entran al teórico** —`quantity` ya son las piezas
  realmente recibidas— pero se guardan: 6 y 10 esta ronda, y son la primera
  pista cuando el conteo de cierre no cuadra.
- **Todo o nada al capturar**: si una fila falla no entra ninguna. En un kardex,
  la duda de qué quedó dentro se paga recontando.

Qué hay en el repo:

- `prisma/schema.prisma` — `InventoryRound`, `InventoryMovement` y el enum
  `InventoryMovementType`. Tres migraciones aditivas; la última crea el índice
  parcial de una sola ronda abierta.
- `lib/inventory-kardex-entry.ts` — validación y cálculo, sin Prisma. 26 pruebas.
- `lib/inventory-kardex.ts` — estado, captura, abrir y cerrar ronda, historial.
- `GET|POST /api/admin/capture/inventory` — estado y movimientos.
- `GET|POST /api/admin/capture/inventory/rounds` — historial, abrir y cerrar.
- `GET /api/admin/capture/inventory/export` — descarga el kardex en el XLSX que
  la tienda ya entrega. La plantilla es `templates/kardex.xlsx`: su propio
  archivo con los datos vaciados y las fórmulas intactas.

🔴 **El archivo NO se rediseña, se rellena.** La toma de inventario la hace un
proveedor externo (**RGIS**) y el formato es de corporativo, a donde se manda.
Cualquier cambio de estructura, estilo o de las tablas es inaceptable.

⚠️ **Por eso el exportador NO usa exceljs.** exceljs reescribe el libro entero y
destroza las tablas de Excel: el archivo obligaba a Excel a «repararlo», los
encabezados perdían su fondo (el texto ya era blanco; el azul se lo daba el
estilo de tabla) y la reparación llegó a **inventar una sucursal** —`03074`— en
una celda que estaba vacía. Se probaron dos rondas de parches sobre exceljs
antes de aceptar que el enfoque era el equivocado.

`lib/kardex-xlsx.ts` edita el XLSX por dentro (es un ZIP de XML) con jszip,
tocando solo filas de datos, rango de tablas y cuatro celdas del resumen.
**Comprobado: 53 de las 68 partes del archivo quedan byte a byte idénticas** al
original; solo cambian las seis hojas, las cinco tablas, `workbook.xml` y sus
dos declaraciones, y desaparece `calcChain.xml` (Excel lo reconstruye).

**No se escribe ningún total.** El libro se marca con `fullCalcOnLoad="1"` y son
las fórmulas originales las que los calculan al abrir. Así el exportado sigue
siendo una hoja de trabajo: si le añaden una fila, todo cuadra solo.

La plantilla se regenera con
`pnpm exec tsx scripts/build-kardex-template.ts <kardex.xlsx>`. Borra las filas
de datos dejando una **fila molde** por hoja —conserva los índices de estilo de
cada columna, sin los cuales las fechas saldrían como números crudos— y borra
los resultados en caché de las fórmulas, que eran cifras reales de la tienda.

**El APTO es SOLO para el desplegable** de destinos y orígenes de traspasos.
Decisión explícita de Adrian: el nombre de la tienda en el resumen lo escribe
Clarvex, no se deduce del código. La celda `E9` traía un
`VLOOKUP(F8, Hoja1!A:B)` y el exportador la sustituye por el nombre real — es la
**única fórmula que se sobrescribe**, y evita depender de un dato que Clarvex no
guarda. `F8` solo se rellena si se pasa `?apto=`.

⚠️ **Los ajustes NO son parte de la operación.** Así funciona de verdad el
cierre: corporativo manda un teórico a RGIS, RGIS cuenta, y **corporativo da de
baja el faltante**; esa baja es la base de la ronda SIGUIENTE. Ejemplo de Adrian:
teórico de corporativo 8000, RGIS encuentra 7990, corporativo da de baja las 10
y la ronda nueva arranca en 7990.

O sea que la diferencia **se resuelve sola al reanclar**, y el tipo `AJUSTE`
queda como salida de emergencia para corregir a mitad de ronda, que hoy no
ocurre. El formato de corporativo tampoco tiene dónde ponerlos y no se añaden al
archivo: si alguna vez se usan, el aviso de `X-Kardex-Warnings` dice en cuántas
piezas discreparán los dos teóricos.

💡 Sin construir: el **teórico que manda corporativo** (8000 en el ejemplo) es un
tercer número, distinto del teórico de Clarvex y del conteo de RGIS. Guardarlo al
cerrar la ronda permitiría comparar los tres.

Bug encontrado al probar el export y corregido: `getKardexState` sin `roundId`
solo miraba la ronda ABIERTA, así que **leer o exportar justo después de cerrar
—el momento más probable— devolvía vacío**. Ahora cae a la última cerrada. La
captura no usa ese respaldo: escribir sigue exigiendo una ronda abierta.
- Las dos rutas registradas en `captureRoutes` del `middleware.ts`.

Probado contra base real, ciclo completo: abrir ronda, rechazo de una segunda
abierta, captura de movimientos, teórico coincidiendo al número, cierre con
diferencia de −75, rechazo de movimientos en ronda cerrada, apertura de la 2ª
ronda con las piezas contadas y su kardex arrancando limpio. Lint, build (salida
sin filtrar) y 721 pruebas en verde.

Lo que se vio en el archivo de la tienda y conviene recordar:

- El catálogo de `Hoja1` trae **72 tiendas Tommy con su APTO** (San Agustín es
  `03029`). Ya está en `lib/inventory-counterparts.ts`, junto con CEDIS y
  Uniformes, y viaja en la respuesta del `GET` para que Retool no mantenga su
  propia copia. **Adrian pidió que aparezcan todas**, aunque en la 1ra ronda solo
  usaron seis destinos: CEDIS (71 envíos) y O. MTY (54) se ofrecen primero.
  El nombre que se muestra es el corto que ya escriben (`O. MTY`, `VALLARTA`),
  no el oficial: quien captura busca por ese.
- ⚠️ **El APTO se guarda aparte de la etiqueta** (`counterpartCode`). Es el
  motivo entero del catálogo: en el papel se anota «CUERNAVACA» y hay **dos**
  (Galerías `03036` y Outlet `03049`); igual con «METEPEC» (`03031` y `03073`).
  Sin el código, ese traspaso deja de ser rastreable.
- Una fila de *Trans. recibidas* (folio `1737816`, 16 pz, CUERNAVACA) **no tiene
  fecha**. Suma al total igual; en el kardex nuevo no pasaría.
- El resumen muestra «Diferencias −7359» y «−100 % de variación» porque la celda
  de existencia física está vacía esperando el conteo. No es un error del
  archivo.

**Desplegado el 17 de agosto de 2026.** Respaldo previo en
`/root/pre-kardex-20260817-0204.dump` (789K), las 4 migraciones aplicadas, las
tablas y el índice parcial verificados en la base, build en verde, PM2 con dos
instancias y health correcto. Los endpoints se probaron contra producción con
`TH SAN AGUSTIN`: devuelven los 7 tipos, las 74 contrapartes y `rounds: []`.

⚠️ Dos trampas del VPS que costaron tiempo y volverán a costarlo:
- **`pg_dump -U postgres` falla**: ese rol NO existe, el usuario es `clarvex`.
  El respaldo sale en 0 bytes y es fácil darlo por bueno.
- **`ADMIN_CAPTURE_SECRET` está entrecomillado en el `.env`**: leerlo con
  `cut -d= -f2-` da 66 caracteres en vez de 64 y produce un 401 idéntico al de
  un token equivocado. Hay que limpiar comillas antes de usarlo en un `curl`.

**Pantalla de Retool publicada como parche `0.0.8`** (commit Retool `8b6e94c`),
ruta `/kardex`, entre «Descuentos» y «Ticket electrónico». Backend en
`backend/kardex/` con el patrón de siempre: `requireManagerIdentity` para el
`storeId`, `clarvexApiCaptura.rawRequest` y los helpers de `restError`. Las dos
funciones mutativas (`saveMovements`, `saveRound`) se aprobaron tras revisar su
código: publicar está bloqueado hasta hacerlo — **una pausa pidiendo aprobación
no es un cuelgue, no cancelarla**.

El export se añadió con `?format=base64` porque el panel no puede pedir el
binario desde el navegador (el secreto no puede viajar al cliente). El runtime de
Retool no expone `utils.downloadFile`, así que la descarga usa un helper propio.

### ⚠️ El `Select` de Radix rompe la app — usar `NativeSelect`

Al abrir la primera ronda desde `0.0.8`, la pantalla se cayó entera con el error
boundary («Something went wrong»). **La escritura funcionó**: la ronda quedó
creada en producción. El fallo era de renderizado.

Causa: la pantalla usaba el **`Select` de Radix** (`lib/shadcn/select.tsx`) en el
selector de tipo de movimiento y en el filtro de la tabla. Ese componente monta
DOM aunque esté cerrado, y en este runtime (React 19 en iframe con CSP) revienta
al montarse. Solo aparecía con una ronda abierta, por eso el estado vacío se veía
bien y todo se caía justo al abrirla.

**El resto de la app nunca usa el `Select` de Radix: todos los desplegables son
`NativeSelect`** (`AttendanceRow`, `ScheduleCell`). Era el único componente fuera
de convención en la pantalla nueva. Corregido en `0.0.9` sustituyéndolo por
`NativeSelect`, conservando el `<optgroup>` de «Excepcionales».

Descartado por el camino, para no volver a mirarlo: no eran los datos (`null` en
`difference`/`closingPieces` y `movements` vacío ya estaban contemplados), no
eran las variantes `success`/`warning` (sí existen, y una desconocida en `cva` no
lanza), y no eran los iconos de lucide.

Confirmado por Adrian: con `0.0.9` **la pantalla ya carga** con la ronda abierta.

### ⚠️ Un hilo de Retool se queda sin commits después de publicar

Tras publicar `0.0.9`, se le pidieron más cambios al **mismo hilo**. El agente los
hizo y dijo «listo», pero al publicar: *«No commits found on this thread branch»*.
Se comprobó leyendo la rama publicada: **seguía con el código viejo**. El trabajo
estaba en el estado del hilo pero sin commit, o sea en el limbo.

**Regla:** después de publicar un hilo, para el cambio siguiente hay que abrir uno
nuevo con `startNewThreadFromMain: true`. Y no basta con que el agente diga que
terminó — hay que **verificar la rama publicada**. Un atajo barato: comparar
`sizeBytes`/`lineCount` del archivo antes y después, sin releer el contenido.

Con el hilo limpio se rehízo el cambio y se publicó como **`0.0.10`**
(9 956 → 10 284 bytes confirmados en `main`).

🟡 **Sin verificar por una persona:** la captura de un movimiento de principio a
fin y el botón de exportar.

### Vista del kardex en Clarvex

`GET /api/kardex` (con sesión, solo lectura) + `/escritorio/kardex` y una tarjeta
en el dashboard. La captura sigue viviendo solo en Retool: dos sitios donde
capturar lo mismo es cómo se acaba con dos verdades.

⚠️ **`/api/kardex`, NO `/api/inventory`.** Esa última ya existía y es el reporte
de **faltantes** de producto (con foto y aviso a gerencia). Al montar esto se
sobrescribió por accidente y hubo que restaurarla con `git checkout`: comprobar
que la ruta está libre antes de escribir el archivo.

`lib/inventory-daily.ts` arma la serie día a día. Emite **todos** los días del
periodo, también los que no tuvieron movimiento: una línea con huecos se lee como
si el inventario hubiera dejado de existir esos días. La tarjeta del dashboard no
se pinta si no hay ronda abierta — un cero ahí se leería como «no queda
mercancía».

**Falta:** decidir si el cierre de ronda se engancha a algo de la app. ⚠️ Ojo: la existencia física la trae **RGIS**, no los `CycleCount` por
marbete, así que ese enganche ya no es evidente.

**El martes 18 de agosto**: no hay que reconstruir la 1ª ronda —serían ~500
movimientos de febrero a agosto—. Se abre directamente la ronda nueva con la
fecha del inventario y las piezas que cuente RGIS como `basePieces`.

✅ **Resuelto:** el conteo lo hace RGIS **antes de abrir**, así que el día del
inventario pertenece a la ronda. Ver la regla del corte más arriba.

### Retiro de Centro de Datos y Ticket electrónico — 14 de agosto

La sincronización heredada con los Excel de Axo quedó retirada de la operación:

- se eliminaron del `crontab` de producción las llamadas a `sync-all`,
  `sync-alert` y `attendance-sync`;
- esos tres endpoints conservan autenticación pero ahora responden como tareas
  deshabilitadas y no leen Excel ni generan alertas;
- los resúmenes diario y de mediodía ya no llaman `syncAllSources`;
- se marcaron como leídas las cuatro alertas heredadas que todavía estaban
  pendientes, sin tocar notificaciones normales;
- Centro de Datos desapareció de la navegación móvil y de escritorio. Las rutas
  antiguas `/datos` y `/escritorio/datos` redirigen a la captura nueva para no
  romper marcadores.

Ticket electrónico conserva su lógica en Clarvex mediante
`GET|POST /api/admin/capture/electronic-tickets`. El dato semanal se guarda en
la primera fila `Kpi` de la semana (fila ancla); el denominador es
`posTransactions` cuando existe y, como compatibilidad, `rdvTransactions` en
datos históricos. Retool nunca elige la tienda: la toma de
`requireManagerIdentity` y solo permite `GERENTE` o `SUBGERENTE`.

La pantalla Retool está publicada como parche **`0.0.7`**, commit Retool
`3efa632`, ruta `/ticket-electronico`. Incluye semanas retail, total de tickets,
captura de electrónicos, porcentaje en vivo, resumen mensual ponderado por
conteos, validación contra valores mayores al total, estados de carga/error y
ambos temas. Se probó una escritura real en TH San Agustín, Retool confirmó un
contador numérico de `1`, se recargó la lectura y se restauró inmediatamente el
valor original; la base terminó sin cambios de prueba pendientes.
La URL pública confirmó las seis rutas del panel: Inicio, Horarios, Asistencia,
KPIs, Descuentos y Ticket electrónico.

Clarvex quedó en `a531f46`, desplegado en producción: lint, TypeScript, build y
las **687 pruebas** pasan. El GET real del endpoint nuevo respondió HTTP 200 con
siete semanas y siete grupos de filas.

### Primera prueba de extremo a extremo: Asistencia ✅

El 13 de agosto a las 09:39 de Monterrey, `jhernandezl2c@gmail.com` guardó una
asistencia desde Retool y la pantalla confirmó `1 registro creado`. Se verificó
directamente en la base de producción que usa Clarvex:

- tienda: `TH SAN AGUSTIN`;
- persona: `ITZEL SAIDY REYES BAUTISTA` (`81893`);
- fecha: `2026-08-13`;
- entrada esperada `10:30`, llegada `12:00`, salida `21:00`;
- `source=MANUAL`, `minutesLate=90`;
- regla confirmada después de la prueba: `status=EXCUSED` y
  `minutesBalance=-90`.

El flujo Retool → endpoint de captura → PostgreSQL → `/api/attendance` quedó
confirmado. La prueba además aclaró la regla real de negocio, que quedó
codificada y cubierta por pruebas:

- hasta 14 minutos después de la entrada esperada: `ON_TIME`, banco sin cambio;
- de 15 a 29 minutos: `LATE` (retardo), banco sin cambio;
- desde 30 minutos: `EXCUSED` (permiso de entrada tarde), se descuenta del banco
  la diferencia completa contra la hora esperada;
- sin marca de entrada, o con texto explícito `FALTA`: `ABSENT`.

Las bandas son relativas al horario de cada persona, no a las 10:30 fijas.

Cambio desplegado en producción el 13 de agosto en `e69f52e`. La fila de Itzel
se volvió a procesar por el endpoint normal de captura y se verificó en la base:
`status=EXCUSED`, `minutesLate=90`, `minutesBalance=-90`, `source=MANUAL`. Las
dos instancias PM2 quedaron `online` y `/api/health` respondió `status=ok`.

### Ajuste de Horarios después de la primera prueba

La primera prueba operativa detectó que Retool bloqueaba todo el guardado cuando
una fila `LABORANDO` no tenía ambas horas y que, por el ancho de la celda, la
salida quedaba recortada. El parche `0.0.3` corrige ambos puntos:

- en `LABORANDO` e `INVENTARIO`, una entrada vacía toma `10:30` y una salida
  vacía toma `21:00`;
- si solo se capturó una de las dos horas, esa hora se conserva y únicamente se
  completa la faltante;
- `DESCANSO`, `VACACIONES` y demás estados no laborados siguen guardando ambas
  horas como `null`;
- Entrada y Salida se muestran apiladas, con etiqueta visible y ancho táctil
  suficiente para móvil.

La misma regla vive en el servidor (`lib/schedule-capture-entry.ts`), no solo en
Retool, para que una interfaz antigua o defectuosa no vuelva a bloquear la
captura. Adrian repitió el guardado desde la cuenta operativa después de recargar
la aplicación y confirmó que ya permite guardar correctamente.

La cuenta administrativa de Adrian (`contacto@clarvex.adrianluna.mx`) **no se
usará para operación ni para la prueba**. Aunque actualmente tiene atributos de
tienda, debe conservarse separada como cuenta de administración. Adrian creará
o indicará otro correo para una cuenta operativa interna con acceso solo a
`captura tiendas`, `role=SUBGERENTE`, `storeId=clarvex-demo-store` y
`storeName=TH SAN AGUSTIN`. Esa segunda cuenta será la primera prueba real de
aislamiento y captura.

Correo elegido: `jhernandezl2c@gmail.com`. La invitación fue aceptada el 13 de
agosto y la cuenta ya está activa. Tiene únicamente los grupos `All Users`
(automático) y `captura tiendas`, sin `admin`, `editor` ni `viewer`. Sus
atributos quedaron guardados y se verificaron cerrando y reabriendo el perfil:
`role=SUBGERENTE`, `storeId=clarvex-demo-store` y
`storeName=TH SAN AGUSTIN`. En este panel cada atributo se persiste con
**Enter**; salir del campo o cerrar el perfil no lo guarda.

Primera invitación del despliegue al resto del equipo enviada el 13 de agosto:
`esoriamontes@gmail.com`, SUBGERENTE de **GUESS Galerías Monterrey**. Quedó en
estado `Pending`, con solo `All Users` + `captura tiendas`, acceso a una app y
dos recursos, sin `admin`, `editor`, `viewer`, workflows ni agentes. Atributos
verificados en el detalle de la invitación: `role=SUBGERENTE`,
`storeId=cmr9yr6te05qagemyll8vv48f` y
`storeName=GUESS Galerías Monterrey`.

✅ **Aceptó el 13 de agosto** y ha entrado desde entonces. Es la primera cuenta
de una tienda distinta a TH San Agustín, así que es con la que conviene
confirmar el aislamiento en la práctica: pedirle que abra la captura y diga qué
tienda le sale. El código no deja otra opción —`getEmployees` recibe solo
`user`, sin parámetro de tienda— pero una prueba real cierra la duda.

⚠️ **`prueba@clarvex.local` quedó DESHABILITADO el 15 de agosto.** Era una
cuenta de tipo *embed* creada sin querer al depurar el certificado, con
identidad de TH San Agustín. Retool no permite borrar usuarios, solo
deshabilitarlos.

La pantalla **Republish to use your custom domain** quedó resuelta el 13 de
agosto. Retool no quitó el aviso con una publicación sin etiqueta; fue necesario
hacer un cambio fuente sin efecto funcional (solo un comentario), publicarlo
como parche `0.0.2` y mantener **Always publish latest changes**. El enlace
limpio ya carga Horarios directamente. Si reaparece, revisar primero la etiqueta
publicada antes de tocar DNS, certificado o Cloudflare.

### Branding del acceso directo

Business permite personalizar nombre de organización, logo, favicon, color de
acento, color de cabecera, visibilidad del menú y remitente de correos. Para el
nuevo App Builder no se admite todavía sustituir por completo la estructura de
la página de login con una app propia; eso es distinto de aplicar branding.

Aplicado el 13 de agosto: nombre **CLARVEX TEAM**, referencias adicionales a
Retool ocultas, acento `#2563EB`, cabecera `#0B0C0F` y menú de usuario oculto.
Logo cargado desde `public/icon-512.png` y favicon desde `public/favicon.ico`.
Retool solo acepta `.ico` para el favicon; se verificó que ese archivo coincide
visualmente con `public/favicon-32x32.png`. La opción **Show logo in app
headers** está activada. Falta definir el remitente de correo.

⚠️ El logo cuadrado se ve sobredimensionado en el login. Retool no publica una
medida obligatoria para el logo (solo admite PNG/JPG), y su vista previa reserva
un área horizontal aproximada de 249 × 87 px. Adrian aprobó el candidato
`public/branding/retool-logo-horizontal.png` (1200 × 300, transparente, símbolo
+ texto «CLARVEX TEAM») y su fuente SVG. **Ya está cargado en Retool** y se
verificó visualmente tanto en el login como en el encabezado de la aplicación.
El favicon continúa usando `public/favicon.ico`.

### Configuración en Retool, y las trampas de cada paso

- **Token**: Settings → API. Scope **solo `Retool Embed`**, nada más. Se muestra
  una única vez.
- **Grupo `captura tiendas`** (id `6998583`): acceso **Use, nunca Edit**, y solo
  a la app «Captura Clarvex» y a los dos recursos de Clarvex. *Use* impide ver el
  secreto o alterar el código que fija la tienda. Los gerentes y subgerentes se
  invitan como usuarios internos; `External Apps` permanece desactivado.
  **No reutilizar Viewer/Editor/Admin**: tienen acceso a *All apps*, o sea
  también al panel de administración con facturación y auditoría.
- **Dominio personalizado**: Settings → **Branding** → campo *Domain name*.
  ⚠️ **No confundir con «Auto-join domains»** de *Advanced settings*: eso son
  dominios de CORREO para que alguien se una a la organización, no la URL.
- **CNAME en Cloudflare**: destino `custom-domain.retool.com` y **proxy en gris
  (DNS only)**. Con la nube naranja, Cloudflare responde con su certificado,
  Retool no puede validar y el dominio se queda «pendiente» sin explicar por qué.
- La API de grupos de Retool (`/api/v2/groups`) devuelve **403 «not available on
  your plan»**. El id del grupo se saca de la URL en Settings → Groups.

---

# 🔧 Cómo se edita la app de Retool — desde el 18 de agosto de 2026

**Ya no se edita desde el agente de Retool ni desde el navegador.** La app vive
clonada en local y se trabaja con el CLI (beta privada, habilitada para la
organización el 18 de agosto de 2026).

**Ruta del clon: `D:\Documents\captura-clarvex`** — fuera del repo de Clarvex, a
propósito, para no mezclar dos historiales de git.

## El ciclo

```bash
retool check      # hooks, validate, typecheck y build en local
retool push       # sube a la rama; corre check antes por su cuenta
retool preview --wait   # opcional: URL de vista previa
retool publish    # publica a producción
```

`retool pull` sincroniza el clon con la rama. La sesión se renueva con:

```bash
retool auth login --device --host https://clarvex.retool.com
```

⚠️ **El flujo de navegador normal falla** — su retorno a localhost da
`ERR_CONNECTION_REFUSED`. Hay que usar `--device`, que imprime un código.

## Trampas del CLI

- ⚠️ **`pnpm-workspace.yaml` es un archivo inmutable de la plataforma.** El gate
  rechaza el push si se le añade siquiera un comentario. Su `allowBuilds.esbuild`
  debe quedar en `true` a secas.
- ⚠️ **Si cambia una función de backend, `retool publish` se bloquea** con
  `fingerprint_mismatch`. Hay que revisar el cambio y publicar con
  `retool publish --approve-functions`.
- ⚠️ **`retool publish` no acepta `--message` ni `--note`.** Va sin argumentos.
- ⚠️ **La vista previa corre dentro de un iframe aislado.** Ni `read_page` ni
  `document.querySelector` desde la pestaña padre alcanzan el DOM: para
  verificar hay que usar capturas de pantalla e interacción real. Y **pide
  sesión**: desde una sesión de agente no se puede abrir, así que esa
  comprobación la hace Adrian.
- ⚠️ **Los archivos de plataforma NO están en git y se quedan atrás.**
  `frontend/tailwind.css` bloqueó un `push` entero el 28 de agosto de 2026 con
  `platformRequiredFiles`: nadie lo había tocado — Retool le añadió el estilo
  del `select` y esta copia local seguía con la versión vieja. El `check`
  restaura algunos solo, pero **este no**, y su contenido tampoco está en
  `.retool/platform-files.json`, que solo guarda huellas. Se recupera clonando
  la app en otra carpeta (`retool clone <uuid> --branch <rama>`, que no crea
  hilo nuevo) y copiando el archivo.
- ⚠️ **`exactOptionalPropertyTypes` está activo.** Un `detail?: string[]`
  significa que la clave puede FALTAR, no que pueda valer `undefined`:
  asignárselo es error de tipos. Hay que omitir la clave.

## El orden al desplegar

Cuando el contrato entre las dos partes cambia —un campo nuevo que Clarvex
manda y Retool lee— **primero Clarvex, después Retool**. Al revés, la pantalla
lee un campo que el servidor todavía no envía y muestra `NaN` o avisos falsos.

⚠️ **Al revés cuando el cambio es de Clarvex y Retool tiene que aguantarlo.** El
27 de agosto Clarvex empezó a mandar el margen en `null` para un día de
devolución; el Retool de entonces reventaba al pintarlo (`money(null)`) y metía
la cadena `"null"` en el borrador. Ahí **Retool va primero**, porque su cambio
acepta las dos formas y el de Clarvex no. La regla real no es «Clarvex primero»
sino **el que aguanta las dos versiones va primero**.

## Cómo hablan entre sí

El frontend de Retool **nunca** llama a la base. Llama a funciones de backend
(`/backend/**`) que a su vez pegan a `/api/admin/capture/*` de Clarvex con
`ADMIN_CAPTURE_SECRET`. La tienda sale de `requireManagerIdentity`, nunca de un
parámetro del cliente.

---

# ✅ AWS — desde el 21 de agosto de 2026

Entraron **$1,000 de créditos por AWS Activate** (crédito `10066304006`).

⚠️ **No son anuales**, como decía antes esta línea: es un único importe que
**vence el 31 de agosto de 2028** y no se renueva. Y lo consumido antes de su
emisión el 24 de agosto se facturó a la tarjeta.

**Clarvex ya corre en AWS** desde el corte del 24 de agosto. Lo que sigue en
esta sección es cómo se entra a la cuenta y las trampas que costaron tiempo.

## Cómo se entra a la CUENTA de AWS

> Esto es el panel y el CLI. Para entrar **a la máquina** por SSH, ver la
> sección siguiente: son dos cosas distintas y ninguna sirve para la otra.

| Dato | Valor |
|---|---|
| Cuenta | `775711761052` |
| Región | `us-east-1` |
| Acceso | IAM Identity Center (SSO), **no** llaves permanentes |
| Portal | `https://d-90667a3e8a.awsapps.com/start` |
| Perfil del CLI | `clarvex` → todo lleva `--profile clarvex` |

La sesión dura 8 horas; se renueva con `aws sso login --profile clarvex`.

⚠️ En Windows el binario **no siempre está en el `PATH`** de una terminal ya
abierta. Llamarlo por su ruta funciona siempre:
`C:\Program Files\Amazon\AWSCLIV2\aws.exe`.

⚠️ La instancia de Identity Center se creó **de región única** a propósito. La
opción multi-región replica a Oregón y para eso usa una clave KMS propia, **que
se cobra aparte** (~$1/mes fijo). Con una sola persona, esa resiliencia no
compra nada.

## Cómo se entra al SERVIDOR

```bash
ssh clarvex-aws
```

Sin llave y sin contraseña. Entra por **Tailscale SSH**, que autentica con la
identidad de Tailscale; el único requisito es tener Tailscale conectado en la
máquina desde la que se entra.

| Dato | Valor |
|---|---|
| Destino | `clarvex-aws.taile59f37.ts.net` — IP privada `100.64.207.65` |
| Usuario | `ubuntu`. ⚠️ La app corre como `ubuntu`, **no como root** |
| Ruta de la app | `/home/ubuntu/clarvex-app` |
| Contenedores | `/home/ubuntu/stack/` |
| Logs de los crons | `/home/ubuntu/logs/` |
| Grupo de seguridad | `sg-0c695d897d47788f7` |

⚠️ **El puerto 22 NO admite la IP de casa** desde el 25 de agosto de 2026. Solo
quedan los tres rangos de Retool, por donde entra el túnel que alimenta la
captura de la tienda — cerrarlos dejaría a la tienda sin capturar. Por eso
Tailscale es hoy la única puerta normal, y cualquier receta con
`ssh -i <llave> ubuntu@44.200.176.214` está caducada.

⚠️ **La llave original del par de EC2 se perdió** y no se recupera: AWS solo
guarda la pública. Por eso no hay un «plan B con llave» — el plan B es EC2
Instance Connect. Ver la memoria `acceso-ssh-instancia-aws`.

Si Tailscale no respondiera, hay dos salidas y el cortafuegos sigue siendo
nuestro:

**a) Reabrir el 22 a tu IP** y usar el alias `clarvex-aws-directo`, que sigue en
el `~/.ssh/config` a propósito:

```bash
aws ec2 authorize-security-group-ingress --group-id sg-0c695d897d47788f7 --protocol tcp --port 22 --cidr TU_IP/32 --profile clarvex --region us-east-1
```

**b) EC2 Instance Connect** desde el panel. No necesita llave ni Tailscale, solo
la sesión de AWS. Es lo que se usó cuando se descubrió que la llave del par se
había perdido.

El detalle operativo completo está en `CLAUDE.md`, sección «Acceso al servidor»:
esa es la fuente, y esto el resumen para no tener que saltar de archivo.

## El Slack CLI está instalado y casi no sirve

`C:\Users\Adrian L\AppData\Local\slack-cli\bin\slack.exe`, v4.6.0, en el PATH de
usuario.

⚠️ **No sirve para administrar la app `Clarvex`.** Gestiona manifiestos de apps
**creadas por él**; la nuestra se creó en el navegador y su manifiesto lo
administra Slack del lado remoto. Los permisos y las suscripciones a eventos se
tocan en `api.slack.com/apps`, y punto.

⚠️ Además **se queda colgado** en su pregunta de primer arranque —la de
compartir datos de uso— incluso con `--skip-update`. Hay que contestarla una vez
de forma interactiva; desde una sesión de agente no se puede.

Se deja instalado por si algún día se construye una app de Slack propia.

## Las demás plataformas

`CLAUDE.md`, sección **«Accesos — el mapa de todas las plataformas»**, tiene la
tabla completa: qué se entra dónde y en qué sitio vive cada credencial. Lo que
conviene saber de memoria:

- **Cuatro servicios no existen fuera de Tailscale** —Vaultwarden, Portainer,
  Uptime Kuma y Syncthing—. Sin la red privada conectada no responden ni con la
  pantalla de acceso, así que «no carga» casi siempre es Tailscale, no el
  servicio.
- **Retool tiene DOS cuentas y no son intercambiables.** La administrativa
  (`contacto@clarvex.adrianluna.mx`) publica e invita; la operativa
  (`jhernandezl2c@gmail.com`) es la que se usa para probar de verdad, porque es
  la única forma de comprobar que el aislamiento por tienda funciona.
- **Ningún secreto se escribe en estos dos archivos.** Se commitean. Va el
  sitio, el usuario y el método; el valor vive en el `.env` del servidor, en el
  de n8n, en Vaultwarden o en las variables de usuario de Windows.

⚠️ Y una que engaña al mirar el servidor: **`docker ps` enseña n8n publicando
`0.0.0.0:5678`**, pero el grupo de seguridad no abre ese puerto. Comprobado
desde fuera: 5678 y 8384 cerrados, solo responde el 443. Lo que lista `docker
ps` es el puerto del contenedor, no lo que llega de internet.

## Alerta de presupuesto — la parte que no es opcional

Presupuesto `clarvex-mensual`: **$20 USD al mes**, avisa al 50 %, al 100 % y
cuando la proyección del mes va a rebasarlo. Va a `contacto@clarvex.adrianluna.mx`.

⚠️ Está creado con **`IncludeCredit: false`**, y ese detalle es todo el punto.
Por omisión AWS cuenta los créditos como descuento: el costo «real» sale en cero
mientras duren, la alerta no salta jamás, y uno se entera del gasto el día que
llega la primera factura de verdad. Así mide el consumo **antes** de los
créditos.

## Bedrock — en producción desde el 21 de agosto

La lectura del reporte del POS (`lib/pos-vision.ts`) ahora va por Bedrock
primero, con **Gemini de respaldo**. No es cambiar de bando: si Bedrock tiene un
mal momento, la captura del día no puede quedarse sin leer.

Medido con una captura real y el mismo prompt de producción: **12 de 12 campos
correctos en 3.7 s**, contra los 10-15 s de Gemini. Desde el VPS, 1.3 s en una
llamada mínima. Con Haiku, el modelo pequeño.

Costo real, con las tarifas de lista: **~$0.002 por lectura**. Una al día son
seis centavos de dólar al mes.

Trampas que costaron tiempo y están cubiertas por prueba:

- ⚠️ **El ID del catálogo NO se puede invocar directo.** Hay que usar el perfil
  de inferencia, con prefijo `us.`:
  `us.anthropic.claude-haiku-4-5-20251001-v1:0`. Sin él, Bedrock responde que el
  modelo «no admite rendimiento bajo demanda», que no dice nada.
- ⚠️ **Bedrock envuelve el JSON en ` ```json `**, a diferencia de Gemini, que lo
  entrega limpio por el `responseSchema`. Sin quitar la envoltura el parseo falla
  SIEMPRE, y falla al final, con el trabajo ya hecho. Lo resuelve
  `stripCodeFence` en `lib/pos-vision-bedrock.ts`.
- ⚠️ Las credenciales llevan **nombre propio** (`BEDROCK_ACCESS_KEY_ID`,
  `BEDROCK_SECRET_ACCESS_KEY`), no las genéricas `AWS_*`. El cliente de R2
  también es del SDK de AWS: unas variables `AWS_*` sueltas en el entorno
  podrían acabar mandando las fotos a otra parte.

La validación se sacó a **una sola función** (`validateVisionText`): venga de
donde venga la lectura, pasa por el mismo esquema y por la comprobación de las
cuentas del reporte. Un proveedor nuevo no puede colarse por una puerta más
floja que el otro.

### Segundo uso: reconocer las zonas del visual — 28 de agosto de 2026

`lib/visual-reconocer-bedrock.ts` reparte las fotos del reporte fotográfico
entre sus zonas comparándolas con las de la semana pasada. Mismas credenciales,
distinto modelo.

⚠️ **Aquí NO sirve Haiku.** Medido contra reportes reales de la tienda, con
referencias de tres semanas antes y cambio de temporada de por medio: Haiku
acierta 11 de 13 y confunde MSW 1 con MSW 2; **Sonnet acierta 13 de 13**. El
lector del POS transcribe números de una tabla; esto es reconocer un sitio por
sus detalles fijos, y no es la misma tarea. Se elige con
`VISUAL_RECONOCER_MODEL`.

Corre **una vez por semana**, ~24 mil tokens de entrada: unos siete centavos de
dólar al mes. Bajar de modelo aquí ahorra nada y cuesta un cruce de zonas que
sale impreso y no nota nadie.

**Cuenta nueva, dos trámites de una sola vez** —ya hechos—: la verificación
automática de AWS (bloquea Bedrock hasta ~2 h) y el formulario de caso de uso de
Anthropic.

## ⚠️ Pendiente: borrar la llave `clarvex-bedrock`

Hay un usuario IAM **`clarvex-bedrock`** con una llave permanente en el `.env`
del VPS, acotado a `bedrock:InvokeModel` y `bedrock:Converse` sobre modelos de
Anthropic y nada más.

Existe SOLO porque Clarvex vivía fuera de AWS. **Ahora la app YA corre en EC2,
así que esa llave sobra**: se le asigna un rol a la instancia y AWS entrega
credenciales temporales solas.

⚠️ **De esa llave cuelgan DOS funciones, no una** (desde el 28 de agosto de
2026): el lector del reporte del POS y el reconocimiento de zonas del visual.
Al pasar al rol de instancia hay que probar las dos — y el segundo usa **otro
modelo**, así que la política del rol tiene que cubrir Sonnet además de Haiku.

Borrarla es parte de la migración, no un extra:

```bash
aws iam delete-access-key --user-name clarvex-bedrock --access-key-id <id> --profile clarvex
aws iam delete-user-policy --user-name clarvex-bedrock --policy-name solo-invocar-bedrock --profile clarvex
aws iam delete-user --user-name clarvex-bedrock --profile clarvex
```

Las credenciales que sobran y nadie borra son las que se filtran dos años después.

## ✅ La migración — CERRADA el 24 de agosto de 2026

> ⚠️ **Lo que sigue es el registro de cómo estaba durante la mudanza, no el
> estado de hoy.** Producción es AWS desde la noche del 24 de agosto y Vultr se
> apagó el 27. La tabla de abajo describe la máquina nueva mientras se preparaba;
> la parte de «los dos conviven» ya no vale.

**Los dos entornos convivieron a propósito.** Vultr fue producción con
`app.adrianluna.mx` mientras AWS corría en paralelo con un dominio NUEVO,
`team.clarvex.tech`. Así no hubo un momento de corte: el dominio viejo vivió
hasta que se decidió apagarlo.

| Pieza | Estado en AWS |
|---|---|
| Instancia | `i-06fd0869766482dc1`, `t4g.medium`, IP `44.200.176.214` |
| Sistema | Ubuntu 24.04 LTS **ARM (aarch64)**, 30 GB, **8 GB de swap** |
| Postgres 16 | corriendo, datos restaurados de un respaldo de S3 y **verificados** |
| Clarvex | PM2 en **cluster con 2 instancias**, health en verde |
| Proxy | Nginx Proxy Manager con certificado Let's Encrypt |
| Dominio | `https://team.clarvex.tech` — **funcionando, probado con PIN** |
| Crons | **APAGADOS a propósito** |

Falta ahí: n8n, Uptime Kuma, Portainer, Vaultwarden, el rol `retool` de la base
y los textos legales.

### Cómo se despliega en la máquina nueva

⚠️ Esto decía `ssh -i ~/.ssh/clarvex_vultr_2026 ubuntu@44.200.176.214`, que hoy
**falla dos veces**: era la llave de *Vultr* apuntando a la IP de *AWS*, y desde
el 25 de agosto de 2026 el puerto 22 ya no admite la IP de casa. Se entra por
Tailscale — ver «Cómo se entra al servidor» más arriba.

```bash
ssh clarvex-aws
cd ~/clarvex-app && git pull
pnpm install && pnpm exec prisma generate
pnpm exec prisma migrate deploy     # solo si hay migración nueva
pnpm run build                       # ⚠️ VERIFICAR que termina bien
pm2 restart clarvex-team --update-env
```

⚠️ **`prisma generate` ANTES del build, y comprobar el build ANTES de
reiniciar.** El 21 de agosto la app se quedó en 502 unos minutos por saltarse
las dos cosas: el cliente de Prisma no conocía una columna nueva, el build
falló, y PM2 reinició igual — dejando las dos instancias sin nada que servir.
Con `| tail` en la tubería, el código de salida es el de `tail`, así que un
`&&` NO detiene la cadena. Hay que mirar la salida.

### ⚠️ Reglas de la convivencia — CADUCADAS, y estaban al revés

> 🛑 **Nada de este bloque se aplica hoy, y seguirlo desharía la mudanza.** Se
> conserva porque explica por qué el corte se hizo como se hizo, no como
> instrucción. Vultr está apagado desde el 27 de agosto de 2026.
>
> Lo cierto hoy: **los 16 crons corren en AWS** y el crontab de Vultr quedó
> vacío. **La captura real ocurre en AWS.** **Retool apunta a AWS.** Leer lo de
> abajo como si siguiera vigente apagaría los crons de producción y mandaría la
> captura de la tienda a una máquina apagada.

Mientras duró la convivencia (21–24 de agosto de 2026):

**Ningún cron en AWS.** Si los dos servidores corren los mismos crons, el equipo
recibe cada notificación push **por duplicado** y los respaldos se pisan. Se
encendían el día que se apagara Vultr, no antes.

**En AWS solo pruebas, nunca captura real.** Todo lo que se capturara ahí se
perdía: el día del cambio se trajo un volcado fresco de Vultr y se restauró
encima. Dos sistemas vivos son dos bases de datos, y bifurcadas no se reúnen.

**Retool seguía apuntando a Vultr.** Era lo que usaba la gerencia a diario.

### Lo que costó tiempo, para no repetirlo

- ⚠️ **El build muere por falta de memoria sin swap.** Misma RAM que Vultr, pero
  aquel tiene 8 GB de swap y la instancia nueva venía sin nada. `next build` se
  mataba con código 137 al verificar tipos.
- ⚠️ **PM2 en modo `fork` no sirve.** `pm2 start "pnpm run start"` deja las dos
  instancias peleando por el puerto 3000 (una acumulaba 7 reinicios). Hay que
  apuntar al binario: `pm2 start node_modules/next/dist/bin/next -i 2 -- start`.
- ⚠️ **Nginx NO resuelve `host.docker.internal`.** Está en el `/etc/hosts` del
  contenedor —`curl` desde dentro funciona— pero nginx usa su propio resolutor
  para nombres en variables y devuelve 502. Hay que poner la **IP del puente**:
  `172.17.0.1` en AWS, `172.18.0.1` en Vultr. Es lo que Vultr siempre usó.
- ⚠️ **El repositorio es privado**: el clon necesita una llave de despliegue,
  generada en la propia máquina y dada de alta en GitHub **sin permiso de
  escritura**.
- ⚠️ **Falta el rol `retool` en la base restaurada.** Son los 76 errores
  ignorados del `pg_restore`. No afecta a los datos, pero hay que crearlo antes
  del corte o el panel se queda sin poder leer.

### La biometría ahora sabe de dominios

Una credencial WebAuthn vale **solo en el dominio donde se registró**. Es una
garantía del estándar —impide que un sitio falso reutilice una huella—, pero la
app no guardaba cuál era, así que en `team.clarvex.tech` seguía ofreciendo
«Entrar con huella» para fallar con «no hay llaves de acceso»: un mensaje del
W3C en inglés que no le dice nada a quien lo vive.

`WebAuthnCredential.rpId` guarda el dominio. Las filas existentes se marcaron
con `app.adrianluna.mx` — es el único que ha existido, así que es un hecho.

⚠️ **La bandera se lee en TRES sitios, y los tres tienen que coincidir.**
Arreglar uno solo deja al usuario peor que antes:

| Ruta | Qué controla |
|---|---|
| `/api/auth/employee-login` | el botón de huella en el login |
| `/api/auth/session` | **el perfil**, que es donde se registra |
| `/api/app-data` | la lista de usuarios |

Se arreglaron de uno en uno y en medio quedó el peor estado posible: el login ya
no ofrecía la huella (correcto) pero el perfil seguía diciendo «Face ID activo»
y por eso **no ofrecía registrarla** — sin ninguna de las dos formas de usarla.
Si aparece un cuarto sitio que lea `biometricEnabled`, va con la misma regla.

Efecto en la mudanza: quien tenía huella en el dominio viejo simplemente no ve
el botón hasta registrarla de nuevo desde su perfil.

### El cambio de dominio: lo que se rompe

Medido antes de decidir: **5 credenciales biométricas** y **15 suscripciones
push** se invalidan, porque unas y otras van atadas al dominio. Es una garantía
del estándar WebAuthn, no un detalle: impide que un sitio falso reutilice una
huella. Las 5 personas tienen que volver a registrarla, y quien tenga la PWA
instalada apunta al dominio viejo.

Con 19 usuarios es asumible, pero **hay que avisarlo**, no descubrirlo.

El aviso previo al corte ya está construido en el layout global:

- `components/DomainMoveBanner.tsx` aparece únicamente en
  `app.adrianluna.mx`; nunca en `team.clarvex.tech`.
- anuncia que Clarvex se mudará próximamente, muestra el dominio nuevo y avisa
  que la huella deberá registrarse otra vez;
- **no enlaza a AWS mientras las dos bases conviven**, porque cualquier captura
  hecha ahí se perderá con el volcado final;
- usa un `Marquee` y una línea `AnimatedBeam` reutilizables de
  `components/magic/`, respeta `prefers-reduced-motion` y no se superpone a las
  cabeceras;
- el descarte dura solo la sesión. No usar `localStorage`: cerrarlo una vez no
  debe silenciar para siempre un cambio de dirección.

**Desplegado en Vultr el 21 de agosto de 2026** como `c48d95e`. El servidor
estaba atrasado respecto de `main` y el primer build se detuvo correctamente
antes de recargar PM2 porque faltaba regenerar Prisma para `rpId`. Se creó el
respaldo `/root/pre-domain-banner-c48d95e-20260821.dump`, se ejecutaron
`prisma generate` y `prisma migrate deploy`, se aplicó
`20260822020000_webauthn_rp_id`, el segundo build terminó limpio y las dos
instancias quedaron `online`; `/api/health` respondió `status=ok`. AWS no se
tocó.

Pendiente de ese cambio: los **textos legales** (`lib/legal-content.ts`) citan
`https://app.adrianluna.mx` como la dirección de la Plataforma en términos,
aviso de privacidad y política de cookies. Eso se actualiza con cuidado, no con
un buscar y reemplazar.

## La migración — el plan original

**No empezada.** El VPS va sobrado: 2 vCPU, 4 GB, carga 0.09, 33 días de
servicio. Migrar es por aprovechar los créditos, no por necesidad.

Tamaños reales medidos, que corrigen la intuición: **25 GB usados de 94**, y la
**base de datos son 25 MB**. Para AWS bastan **30 GB de EBS** (~$2.40/mes) — un
volumen se puede agrandar en caliente pero **nunca encoger**, así que empezar
chico es estrictamente mejor. En Vultr los 100 GB venían con el plan; aquí se
pagan.

Costo estimado de la máquina equivalente (`t4g.medium` + 30 GB): **~$27/mes**,
frente a los ~$24-30 de Vultr. Los créditos cubren unos dos años y medio.

### Orden acordado, y por qué

1. Alerta de presupuesto ✅
2. Bedrock ✅
3. Máquina en AWS con 30 GB
4. Postgres y la app, en un **dominio de prueba**
5. Los demás servicios: n8n, Uptime Kuma, Portainer
6. **Vaultwarden aparte y con calma** — es el gestor de contraseñas; ahí se
   verifica que se puede entrar ANTES de tocar nada más
7. **DNS al final**
8. Vultr encendido **un mes** como red de seguridad

Mientras el DNS no se toque, la tienda no se entera de nada. Ese es todo el
truco: el paso reversible va al último.

### DNS en Cloudflare

Token de API acotado a `Zona · DNS · Editar` sobre `adrianluna.mx`, con
caducidad de un mes. Vive en la variable de usuario de Windows
`CLOUDFLARE_API_TOKEN`. Ojo: no aparece en una terminal ya abierta; se lee con
`[Environment]::GetEnvironmentVariable("CLOUDFLARE_API_TOKEN","User")`.

⚠️ **El filtro de IP del token se dejó vacío a propósito.** Con IP dinámica, el
token deja de funcionar justo el día de la migración, sin avisar y sin razón
aparente. La protección es la caducidad corta.

Cinco registros A apuntaban a `216.238.88.93`, **todos con proxy activo**:

| Registro | Qué es | Hoy |
|---|---|---|
| `app` | Clarvex | pantalla de mudanza, ya en AWS |
| `n8n` | webhook de fotos a Telegram | en AWS |
| `vault` | Vaultwarden | **sin DNS público** — solo Tailscale |
| `status` | Uptime Kuma | **sin DNS público** — solo Tailscale |
| `docker` | Portainer | **sin DNS público** — solo Tailscale |

⚠️ **Esa tabla es de ANTES del corte.** Los tres últimos salieron de internet el
25 de agosto de 2026 y hoy se sirven con `tailscale serve`; los dos primeros
apuntan a `44.200.176.214`. Sacar tres dominios del certificado obligó a
reemitirlo: si no, la renovación habría fallado **para los cinco**.

### n8n: fotos, PDF y alertas de operación — 22 de agosto de 2026

El workflow activo `Clarvex — Fotos y PDF a Telegram`
(`l8q88gnWzcwYDpvp`) recibe los tres formatos por el mismo webhook. El orden es
obligatorio: primero `body.format == "alert"`; solo la salida falsa pasa al IF
existente `body.format == "document"`. Así una alerta de texto nunca llega a
`sendPhoto` ni a `sendDocument`.

```text
Webhook → Es alerta? ─true──→ Telegram - Alerta (sendMessage)
                     └false─→ Es PDF? ─true──→ Telegram - Documento (PDF)
                                        └false─→ Telegram - Foto
```

La app ya arma el contenido: alertas con `title` + `text`, archivos con
`caption` + `imageUrl`. n8n solo enruta y reenvía. El filtro reproducible está
en `scripts/n8n-add-alert-routing.jq`; antes de aplicarlo se guardó
`/root/n8n-workflow-backups/20260822-before-alert-routing-v6.json`.

Validación real de las tres ramas sobre la versión publicada
`e06417f4-2bd6-41a5-82fa-15394849e78d`: ejecución `140` → alerta,
`141` → foto y `142` → documento PDF. Las tres terminaron en `success` y
recorrieron únicamente su nodo final correspondiente de Telegram. El workflow
quedó activo después de reiniciar solo el contenedor `n8n`.

Que estén *proxied* es la clave del día de la migración: el tráfico entra por
Cloudflare, así que el cambio de IP se propaga casi al instante **y la reversa
también**, sin esperar TTL. El paso más temido acaba siendo el más reversible.

### Qué NO montar

Los que se comen créditos sin que nadie lo note:

| Servicio | Costo | Por qué no |
|---|---|---|
| NAT Gateway | ~$32/mes | El clásico. Cuesta más que el servidor entero |
| Load Balancer | ~$16/mes | Con una sola máquina no balancea nada |
| EKS | ~$73/mes | Para una app en PM2 es artillería |
| RDS Multi-AZ | doble | La alta disponibilidad no sirve con una sola app |

Y **CloudWatch Logs** con retención larga: barato por GB, pero una app habladora
llena gigas sin avisar.

## Reglas que salieron de esto y no hay que romper

**La tienda sale de la IDENTIDAD, nunca del cliente.** Ni `/api/retool/embed-url`
ni las funciones de Retool aceptan `storeId` como parámetro. Si lo aceptaran, una
gerente podría capturar los horarios de otra tienda. En Retool lo aplica
`requireManagerIdentity` (`/backend/schedules/identity.ts`), que además corta si
el rol no es GERENTE o SUBGERENTE.

**Sin identidad no hay respaldo: se muestra un aviso y se para.** Nunca volver a
un selector de tienda como alternativa — ese era justo el agujero.

**Un guardado que miente es peor que uno que falla.** La app de Retool anunciaba
«Cambios guardados» sin haber escrito nada, porque un `as SaveResult` dejaba
pasar cualquier respuesta. Ahora solo declara éxito si llegan contadores
numéricos reales; cualquier otra cosa es error ruidoso con el JSON crudo a la
vista. **No reintroducir casteos a ciegas sobre respuestas de red.**

**La captura NO borra filas.** El importador de Excel sí puede, porque el archivo
es una foto completa de la semana. Una captura es una edición parcial: borrar lo
que no venga en el cuerpo vaciaría la semana al guardar una celda.

**El estado del día de asistencia no se captura, se deriva.** `classifyDay` y
`dayBalanceMinutes` lo calculan desde el horario, igual que el importador. Si la
pantalla pudiera mandar el estado, se podría marcar «a tiempo» un retardo.

## Trampas verificadas en producción

- **R2 debe usar IPv4 en el agente HTTP, no solo en DNS.** El 13 de agosto el
  kiosko dejó fotos, escaneos y PDFs indefinidamente en «Procesando»: no hubo
  filas nuevas de `ChecklistEntry`/`ChecklistScan`. Cloudflare publica A y AAAA,
  pero el VPS no tiene ruta IPv6 funcional. `setDefaultResultOrder("ipv4first")`
  redujo el problema, aunque llamadas del AWS SDK todavía tardaron 20–90+ s. La
  solución definitiva (`a20aff1`) es el `NodeHttpHandler` de `lib/r2.ts` con
  agente HTTPS `family: 4`, `keepAlive`, conexión de 5 s y socket de 30 s. No
  retirarlo mientras no exista IPv6 funcional. Producción quedó verificada con
  health profundo en 411 ms y escritura + lectura de metadatos en 553 ms; el
  objeto temporal se borró. Los intentos anteriores al despliegue no se
  guardaron y deben repetirse.
- **`Schedule.date` va a medianoche UTC.** Había 4 filas a mediodía que
  duplicaban días; ya se bloqueó la entrada de fechas fuera de medianoche.
- **Ningún horario real trae `startTime`.** La asistencia asume la hora estándar
  de tienda (10:30) para calcular retardos, y gerencia lo parchea a mano. Es una
  oportunidad de arreglarlo de raíz al montar la captura.
- **El usuario kiosko no es un asesor.** Filtrar por `role: "ASESOR"` a secas lo
  incluye. Usar `ADVISOR_WHERE` / `PERSON_WHERE`, y en Retool el filtro
  `"checklistOnly" = false` es obligatorio.

## Cosas del entorno que cuestan tiempo si no se saben

- **El agente de Retool se para sin avisar** y su estado sigue diciendo
  «activo»: unas veces esperando aprobación humana, otras dejando la rama **sin
  commit**. Antes de publicar, comprobar que hay `commitSha`; si no lo hay, el
  botón de publicar no responde y no es culpa de quien lo pulsa.
- **Aprobar funciones que escriben es un paso humano.** No se puede automatizar.
- **`rawRequest` de Retool no lanza excepción en un 401**: devuelve el cuerpo del
  error, así que un fallo de autenticación parece éxito si no se valida.
- **Verificar el build sin filtrar la salida.** Un `| tail -6` hace que el código
  de salida sea el de `tail`, no el del build. Ya pasó en esta sesión.

---

## Project Vision

CLARVEX Team is a premium retail operations platform focused on store managers, assistant managers and sales associates.

The application must feel like a modern SaaS product comparable to Linear, Stripe Dashboard, Notion, Apple Business Manager and modern retail platforms.

Every screen must be mobile-first.

---

## Design System

### Visual Style

* Premium enterprise SaaS
* Estética minimalista Apple/Linear
* Temas claro y oscuro
* Fondo claro `#FAFAFB`; fondo oscuro `#0B0C0F`
* Acento azul `#2563EB` en claro y `#6B9BFF` en oscuro
* Glass y blur solo en superficies flotantes
* High contrast typography
* Clean spacing
* Minimal borders
* Smooth animations

### UX Rules

* Never create ugly admin panels.
* Avoid generic Bootstrap appearance.
* Every screen must look production ready.
* Every card must have hierarchy.
* Use loading states.
* Use empty states.
* Use hover states.
* Use subtle animations.

### Mobile Rules

* Mobile-first design.
* Must work perfectly on Android.
* Bottom navigation required.
* Large touch targets.
* Sticky actions when appropriate.

---

## Component Standards

Create reusable components:

* Button
* Card
* KPI Card
* Progress Card
* Activity Feed
* Status Badge
* User Avatar
* Notification Card
* Task Card

Never duplicate UI logic.

---

## Dashboard Standards

Manager dashboard must include:

* Store performance
* Team performance
* Pending tasks
* Critical alerts
* Daily plans
* Rankings

Associate dashboard must include:

* Daily target
* Daily sales
* KPI progress
* Schedule
* Daily plan
* Notifications

---

## Data Visualization

Use modern charts.

Preferred:

* Recharts

KPI cards must include:

* Trend
* Delta
* Progress
* Visual indicator

---

## Notifications

Design a complete notification system:

* Push notifications
* Read status
* Priority levels
* Notification center

---

## Code Quality

* TypeScript strict mode.
* No any types.
* Reusable hooks.
* Reusable services.
* Clean architecture.
* Server actions when possible.
* Prisma ORM.
* PostgreSQL.

---

## Future Features

Design architecture ready for:

* AI assistant
* Multi-store support
* Regional managers
* Retail analytics
* Performance reviews
* Commission calculations
* Attendance tracking
* Task automation

Always build with scalability in mind.

---

## Cursor Cloud specific instructions

Single Next.js 15 (App Router) PWA backed by PostgreSQL via Prisma. `pnpm` is the package manager. The update script runs `pnpm install` + `pnpm exec prisma generate` on startup; everything below is not handled automatically and must be done by the agent when needed.

### PostgreSQL
* PostgreSQL 16 is installed locally (not Docker). Start it before running the app or DB-backed tests: `sudo pg_ctlcluster 16 main start` (idempotent; safe if already running).
* Role `clarvex` (password `CambiaEstaPasswordSegura123`), databases `clarvex_team` (dev) and `clarvex_test` (tests). The password value is intentional: `tests/security-protection.test.ts` hardcodes it as the expected prod URL.
* Data persists in the VM snapshot, so migrations/seed generally only need re-running after schema changes: dev = `pnpm exec prisma migrate deploy` + `pnpm exec tsx prisma/seed.ts`; test = same `migrate deploy` against `clarvex_test` then `NODE_ENV=test ALLOW_INTEGRATION_TEST_DATABASE=true pnpm exec tsx tests/seed-test-db.ts`.

### Env files (gitignored, pre-created in the VM)
* `.env` and `.env.local` hold the dev config; `.env.test` holds the test config (see `docs/testing/SAFE_TEST_ENVIRONMENT.md` and `.env.example`). If missing, recreate from those templates.
* Non-obvious: the test-safety check (`tests/helpers.ts`) reads the prod `DATABASE_URL` from `.env` (not `.env.local`). `.env` must point at `clarvex_team` and `.env.test` at a DB whose name contains `test`, or seeding/tests abort.

### Running the dev server
* `pnpm dev` (port 3000). Standard commands are in `README.md` / `package.json`.
* Critical caveat: never start the dev server (or any `next` process) with `NODE_ENV=test` or `ALLOW_INTEGRATION_TEST_DATABASE` set. `lib/prisma.ts` has a guard that throws (HTTP 500 on every route) unless those two are consistent, and `next dev` forces `NODE_ENV=development` internally, so a test-flavored env can never be satisfied. Watch for these leaking via an inherited/tmux environment; start with a clean env if in doubt.
* Login: seeded users `81893` (GERENTE), `102259` (SUBGERENTE), `95739` (ASESOR) were given PIN `1234` during setup. Brand-new users have no PIN and PIN setup requires an authenticated manager/subgerente (see `app/api/auth/employee-login/route.ts`); set a PIN directly with bcrypt (`hashPin`) if you need a fresh login.

### Lint / typecheck / test / build (matches `.github/workflows/ci.yml`)
* `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test` (903 pruebas al 22 de agosto de 2026; la integración usa `clarvex_test` migrada y sembrada), `pnpm audit --audit-level=high`. `pnpm test:security-protection` también pasa.
* Known-broken: `pnpm test:integration` fails because it spawns `next dev` with `NODE_ENV=test`, which Next forces back to `development`, tripping the `lib/prisma.ts` guard. It is not part of CI. The harness also SIGKILLs only the parent, leaving orphaned `next-server` processes on port 3101 — kill them by PID if you hit `EADDRINUSE`.

### Cuota Justa + RDS nativos (22 de agosto de 2026)

La operacion semanal ya no necesita armar el Excel a mano. Retool tiene una
ruta nueva, **`/cuota-justa`**, que captura minimos diarios, reparte porcentajes,
muestra el RDS en vivo y exporta el mismo libro de la tienda ya lleno. El pegado
de CJ en KPIs se conserva temporalmente como respaldo, pero deja de ser el flujo
principal.

🔴 **La Cuota Justa y el RDS tienen selectores independientes.** Por defecto el
RDS abre la semana anterior y la CJ la semana actual: el domingo se resume la
semana que termino el sabado y se prepara la que acaba de iniciar. Los endpoints
reciben `reportWeekStart` y `quotaWeekStart`; `weekStart` solo se conserva como
fallback heredado. `lib/weekly-performance-periods.ts` normaliza ambos domingos
en UTC y no obliga a que sean consecutivos.

Antes del primer guardado se pueden mover ambos selectores. En cuanto existe un
borrador, la pareja queda fija: cambiar la semana de CJ despues de haber escrito
sus `dailyGoal` dejaria metas en dos semanas y no hay una restauracion segura del
valor anterior. El historial siempre reabre las dos semanas asociadas.

- `lib/fair-quota.ts` es el motor puro. La meta diaria es `minimo x 1.15`.
  Gerente recibe 10 %, subgerente 15 % y el remanente se divide entre asesores
  presentes. Si cambia el horario, los porcentajes se ajustan; `INVENTORY`
  cuenta como laborado. Un ajuste manual tiene que sumar exactamente 100 % y
  quien no labora no puede recibir porcentaje. El residuo monetario va a la
  ultima persona para que la suma cierre hasta el centavo.
- `WeeklyPerformanceClose` se identifica por la semana del RDS y enlaza la
  Cuota Justa de la semana siguiente. `DRAFT` admite cambios; `FINALIZED`
  congela ambos periodos y ya no se edita.
- `GET|POST /api/admin/capture/weekly-performance` lee/guarda. Guardar solo toca
  `Kpi.dailyGoal` y el `KpiTarget` semanal de WhatsApp: **nunca ventas**.
- `GET /api/admin/capture/weekly-performance/export` devuelve el XLSX, tambien
  en base64 para Retool. Acepta `document=quota|rds|combined`: genera
  `CUOTA-JUSTA-S{n}.xlsx`, `RDS-S{n}.xlsx` o el libro combinado. La plantilla exacta esta en
  `templates/cuota-justa-rds.xlsx` y se modifica con JSZip, sin redisenarla.
  Se rellenan `CJ` y `RDS`, se eliminan los `#REF!` heredados de la hoja oculta
  `HORARIOS` y Excel recalcula las formulas al abrir. Los archivos separados no
  borran hojas: ocultan la seccion ajena y abren en `CJ` o `RDS`, conservando
  formulas, nombres definidos y compatibilidad con la plantilla corporativa.
- En las dos tablas de `CJ` y en los encabezados de `RDS` se escribe solo el
  nombre corto de operacion. `firstName()` conserva el primer nombre salvo la
  excepcion explicita `JESUS ADRIAN ...` -> `Adrian`. No reordena personas ni
  altera porcentajes, metas, ventas o formulas.
- Retool usa `backend/weeklyPerformance/`, fotos del equipo, historial de 12
  semanas, borrador, cierre protegido y descarga. `retool check` pasa hooks,
  validate, typecheck y build.
- Validacion local: ESLint limpio, build Next limpio y **900 pruebas** en verde,
  incluida la apertura real del XLSX generado con sus cinco hojas.

El orden de salida es obligatorio: migracion + API de Clarvex primero; Retool
despues con `retool publish --approve-functions`.

**Desplegado el 22 de agosto de 2026.** Clarvex `2c358cb`, migracion
`20260822183000_weekly_performance_close` aplicada y respaldo previo en
`/root/pre-weekly-performance-20260822.dump` (827K). El build de produccion
paso, las dos instancias PM2 quedaron `online` y `/api/health` respondio `ok`.
Retool publico el commit funcional `7fb6cbf` y avanzo la rama al commit de
publicacion `d433df9`. La prueba real de solo lectura cargo TH San Agustin,
semana 33, siete dias y cinco colaboradores; el exportador produjo
`CUOTA-JUSTA-RDS-SEMANA-33.xlsx` valido, de 51,098 bytes, sin escribir datos.

**Correccion de periodos desplegada el 22 de agosto de 2026.** Clarvex
`17c1826`, sin migracion adicional; Retool `ce2b0f3`, con commit posterior al
publish `ae511d5`. La pantalla muestra por separado "RDS, semana que termina" y
"Cuota Justa, proxima semana". La prueba real devolvio meta historica de
$132,962.06 para el RDS S33 y una CJ independiente para S34. El libro se genero
como `CUOTA-JUSTA-S34-RDS-S33.xlsx` (51,058 bytes), recalculo en Excel con cero
errores de formula. Build de produccion limpio, dos PM2 `online` y health `ok`.

**Selectores independientes desplegados el 22 de agosto de 2026.** Clarvex
`ada8c46`, sin migracion; Retool `afa34f8`, con commit posterior al publish
`e617f3f`. La prueba real pidio RDS S33 y CJ S35 y el contrato devolvio ambos
rangos exactos, confirmando que no se fuerza `+1 semana`. Retool abre por defecto
RDS anterior/CJ actual, muestra flechas propias en cada bloque y fija la pareja
despues del primer borrador.

**Exportaciones separadas desplegadas el 22 de agosto de 2026.** Clarvex
`72c011a`; Retool `1136ccf`, con commit posterior al publish `586cc23`. La pantalla
ofrece `Exportar Cuota Justa`, `Exportar RDS` y `Archivo completo`. Cuota abre
directamente en `CJ` con `RDS` oculta; RDS abre en `RDS` con `CJ` oculta. Los
dos libros individuales se recalcularon con Microsoft Excel: pestaña activa
correcta y cero errores de formula. En la prueba real de TH San Agustin se
generaron `CUOTA-JUSTA-S34.xlsx` (51,060 bytes), `RDS-S33.xlsx` (51,063 bytes)
y `CUOTA-JUSTA-S34-RDS-S33.xlsx` (51,057 bytes). La suite queda en 900 pruebas;
build de produccion limpio, dos procesos PM2 online y health `ok`.

**Nombres cortos ajustados el 22 de agosto de 2026.**
`lib/weekly-performance-xlsx.ts` aplica la regla comun de
`lib/weekly-close.ts` a `CJ!C14:C23`, `CJ!C29:C38` y `RDS!D6:M6`. La cobertura
usa los cinco nombres reales de TH San Agustin y verifica Itzel, Adrian, Alonso,
Jazmin y Waira. Desplegado en Clarvex `434cc6a`, sin migracion ni publicacion de
Retool. El smoke de produccion descargo el archivo combinado y confirmo esos
cinco nombres en las dos tablas de CJ y en RDS; PM2 quedo con dos procesos
online y `/api/health` en `ok`.

**Guardado independiente de Cuota Justa y RDS (22 de agosto de 2026).** La UI
ya no presenta un borrador o cierre compartido. Cada seccion tiene su propio
boton `Guardar` y su propia exportacion; al final solo permanece `Exportar Excel
completo`. El selector tampoco muestra una flecha entre periodos, porque son
documentos independientes.

- `POST /api/admin/capture/weekly-performance` acepta `scope: quota|report`.
  `quota` conserva el comportamiento de negocio existente: valida el reparto,
  escribe `dailyGoal`, actualiza WhatsApp y recalcula acumulados. `report` no
  toca metas ni Cuota Justa: guarda exclusivamente el snapshot actual del RDS.
- La migracion aditiva
  `20260823004500_weekly_performance_independent_documents` agrega
  `quotaSavedAt/By`, `reportSnapshot` y `reportSavedAt/By`. El backfill marca
  todos los registros anteriores como cuotas guardadas y solo trata como RDS
  guardados a los cierres que ya estaban `FINALIZED`.
- Un RDS guardado se compara con los KPIs actuales. Si venta, meta o indicadores
  cambian despues, `reportDirty` obliga a volver a guardar antes de exportar; la
  Cuota Justa permanece intacta.
- Compatibilidad durante el despliegue: `action=draft|finalize` sigue aceptado
  para la version anterior de Retool. Los cierres antiguos finalizados siguen
  congelados; la interfaz nueva ya no crea cierres conjuntos.
- Validacion local: 903 pruebas, ESLint, tipos y build Next limpios; `retool
  check` pasa hooks, validate, typecheck y build.

**Correccion del payload de Cuota Justa (29 de agosto de 2026).** El boton
`Guardar Cuota Justa` fallaba aunque la UI mostrara 100 %: la tabla completaba
cada celda visible desde `live.days`, pero el `percentages` enviado al backend
seguia siendo el estado parcial editado. Con `2026-09-04` llegaba una suma de
60 %, y el backend hacia lo correcto al rechazarla. Retool `bf77d5f` ahora
materializa el payload desde `live.days` antes de guardar, y al cargar/recibir
respuesta normaliza el estado desde `quota.days.allocations`. `quotaDirty`
tambien dejo de depender de `JSON.stringify`: compara semanticamente
`minimums`, `whatsappBudget` y porcentajes por fecha/persona con tolerancia
numerica, ignorando orden de claves. `retool check` paso completo; publicado en
Retool, commit post-publicacion `4f79fdb`.

**Correccion de sumas del XLSX de Cuota Justa (29 de agosto de 2026).** La
plantilla `templates/cuota-justa-rds.xlsx` usa bloques combinados para cada dia:
`D:E`, `F:G`, `H:I`, etc. El valor real vive solo en la celda izquierda; la
derecha queda vacia para que los totales `SUM(D:Q)` no dupliquen nada. El
exportador estaba escribiendo fecha, `MINIMO` y WhatsApp en ambos lados del par,
y por eso la suma de mínimos no cuadraba al abrir el Excel. Ahora
`lib/weekly-performance-xlsx.ts` solo escribe `D/F/H/J/L/N/P` en esas filas, y
la regresion verifica que `E/G/I/K/M/O/Q` no reciban valor directo.

**Desplegado el 22 de agosto de 2026.** Clarvex `3c5a3f0`; migracion aplicada;
Retool publico el commit funcional `4781945` y avanzo la rama al commit
post-publicacion `c8d3873`. Respaldo previo replicado en R2 y S3 como
`backups/clarvex_team-2026-08-23-01-13.dump` (0.81 MB). La prueba real envio
`scope=quota` para TH San Agustin, S34, usando exactamente su plan vigente:
`quotaSaved=true`, `reportUnchanged=true` y `reportSaved=false` para RDS S33.
Esto demuestra que hacer solo Cuota Justa ya no crea ni guarda un RDS. Build de
produccion limpio, dos PM2 online y `/api/health` en `ok`.

### PDF de Cuota Justa y RDS - desplegado

`GET /api/admin/capture/weekly-performance/export` acepta ahora
`output=xlsx|pdf`; si se omite conserva XLSX para no romper las funciones
existentes. `document=quota|rds|combined` aplica igual a ambos formatos.

- `lib/weekly-performance-pdf.ts` genera Carta horizontal con `pdf-lib`; no usa
  Excel, LibreOffice ni un navegador en produccion.
- Cuota Justa replica el archivo corporativo compartido por Adrian: cabecera de
  tienda y semana, minimo/meta por dia, Punto de Venta, PPTO y WhatsApp.
- RDS conserva el mismo lenguaje visual y separa Punto de Venta, indicadores,
  perdidas, indicador a trabajar y WhatsApp. El combinado tiene dos paginas.
- Los nombres pasan por `firstName`, incluida la excepcion de Adrian.
- Los tres PDF de prueba se renderizaron a PNG y se revisaron completos; no hay
  texto cortado, tablas fuera de pagina ni glifos rotos.
- Clarvex `20edcb3` esta desplegado en Vultr. Una prueba real de TH San Agustin
  genero un PDF de 22,408 bytes, `%PDF-`, una pagina de 792 x 612 puntos. PM2
  quedo con dos procesos online y `/api/health` en `ok`.
- Retool `cfc5e4a` agrega en cada seccion `Exportar Excel` y `Exportar PDF`, con
  estado de carga propio, y mantiene `Exportar Excel completo`. Se publico el
  22 de agosto de 2026 y Retool avanzo la rama al commit posterior a publicacion
  `820daca`. La sesion del CLI se renovo con el flujo `retool auth login
  --device`; `retool push` y `retool publish --approve-functions` terminaron en
  verde.
- Validacion: 905 pruebas, ESLint, tipos y build de produccion en verde.

**Correccion del XLSX de RDS desplegada el 22 de agosto de 2026 (`d63da30`).**
El archivo tenia tres fallos relacionados que no detectaba ExcelJS:

- `RDS!D7:M7` y `RDS!D25:M25` conservaban formulas hacia `CJ`, por lo que
  mostraban la meta de la semana siguiente en vez de la meta historica del RDS;
- al borrar personas/columnas vacias se partian grupos de formulas compartidas
  (`t="shared"`), y Excel obligaba a usar **Fix it** para reconstruirlos;
- se quitaba `calcChain.xml` sin retirar todas las partes de calculo huerfanas.

El exportador expande primero las formulas compartidas a formulas A1
independientes, escribe `report.goal` y `report.waMeta` directamente en RDS y
elimina `calcChain.xml`/`metadata.xml` junto con sus declaraciones. Cuota, RDS y
combinado se abrieron con Microsoft Excel en modo normal y recalcularon sin
reparacion. La prueba real de produccion genero RDS S33: `D7` fue `$12,315.33`
y `D25` `$118.38`, exactamente iguales al contrato JSON de la misma semana.
Retool no requirio cambio: sus botones ya consumen este endpoint. Build, tipos,
ESLint y 905 pruebas en verde; dos procesos PM2 online y health `ok`.

**Indicadores de alcance del PDF desplegados el 22 de agosto de 2026
(`2bfe121`).** El RDS en PDF replica los iconos condicionales de la plantilla,
incluido el total de tienda:

- Punto de venta: punto rojo por debajo de 85 %, punto negro desde 85 % y menos
  de 100 %, estrella dorada desde 100 %.
- WhatsApp: punto rojo por debajo de 100 % y estrella dorada desde 100 %; no usa
  el estado negro, exactamente como el XLSX.
- Sin meta o sin venta capturada se conserva `-` sin inventar un indicador.

Los iconos son vectores de `pdf-lib`, no glifos dependientes de una fuente. Se
renderizaron y revisaron el RDS independiente y la pagina RDS del combinado. La
prueba real de produccion genero RDS S33 de 15,661 bytes, una pagina Carta
horizontal; sus cinco alcances y el total, todos mayores a 100 %, mostraron
estrella. Validacion: 906 pruebas, ESLint, tipos y build limpios; dos procesos
PM2 online y `/api/health` en `ok`. Retool no requirio cambio ni republicacion.

**Estado guardado del RDS corregido el 22 de agosto de 2026 (`46e4a41`).** El
boton `Guardar RDS` si persistia el snapshot y actualizaba `reportSavedAt`, pero
la respuesta seguia enviando `reportDirty=true`; por eso el aviso no
desaparecia y las exportaciones permanecian bloqueadas. La causa era comparar
el snapshot `jsonb` con `JSON.stringify`: PostgreSQL no conserva el orden de
las claves y algunos totales vuelven con ruido de punto flotante, por ejemplo
`213319.71` frente a `213319.71000000002`.

`lib/weekly-performance-documents.ts` ahora hace una comparacion semantica:
ignora el orden de claves de objetos, conserva el orden de arreglos y considera
iguales los numeros dentro de una tolerancia de `0.000001`. Un cambio real de
un centavo sigue marcando el RDS como pendiente. Produccion confirmo TH San
Agustin S33 con `reportDirty=false`, sello de guardado vigente y exportacion PDF
valida de una pagina; dos procesos PM2 online y `/api/health` en `ok`.
Validacion local: 908 pruebas, ESLint, tipos y build limpios. Fue solo un parche
del backend de Clarvex: Retool no requirio cambio ni republicacion.

#### Importador CJ heredado (respaldo; construido el 17 de agosto de 2026)

Pegar la tabla de la hoja **CJ** del archivo de la tienda y sembrar las metas
diarias, en vez de teclearlas día a día. Retool `0.0.11`, bloque arriba de KPIs.

- `lib/cuota-justa.ts` — parser del pegado y emparejamiento de nombres, sin
  Prisma, 23 pruebas. `lib/goal-capture.ts` escribe. Endpoint
  `POST /api/admin/capture/goals`, con `preview: true` que no escribe nada.
- **Cada día ocupa DOS columnas** (% e importe) y la fila `FECHA` solo trae la
  fecha en la primera: el importe está en la columna SIGUIENTE. La fila `META`
  es la excepción —está combinada— y su importe cae en la MISMA columna.
- Este importador heredado ignora WhatsApp; la pantalla nativa sí lo captura y
  lo guarda como `KpiTarget` semanal.
- **Nunca se pisan las ventas**: si el día ya tiene KPIs, solo se toca
  `dailyGoal`. Verificado contra base real.
- **Nunca se adivina una persona**: si un nombre encaja con varias, la carga se
  detiene entera. Sembrarle una semana a quien no es deja su alcance y su
  comisión mal sin que nadie lo note.
- Cuadra el reparto contra la meta de tienda de cada día y avisa si no suma: es
  la señal de que el pegado se quedó corto de filas.

Probado en producción con la semana 33 de TH SAN AGUSTIN: 5 personas, 7 días,
26 filas creadas y 9 actualizadas, los cinco nombres emparejados.

#### ✅ RESUELTO: la meta del mes venía congelada del RDV muerto

No era caché ni las filas nuevas. `lib/services/kpi-service.ts` prefería, en
vista **mes**, los **TTLS del RDV** que viajan dentro del último log de sync
`SUCCESS` del mes retail consultado (`pickTtlsForMonth`). El último de esos logs
es del **11 de agosto a las 23:00** — justo antes de que Axo cortara los enlaces.
Desde entonces la meta, los tickets y las piezas de tienda quedaron clavados en
la foto de ese día, sin importar lo que se capturara después.

Los números lo confirman al centavo. En `clarvex-demo-store`:

| | TTLS congelado | Suma real del periodo |
|---|---|---|
| Meta agosto | 222,874.94 | **355,837.02** |
| Tickets | 158 | **251** |
| Piezas | 321 | **518** |

Y 222,874.94 no era coincidencia: es la suma de las semanas 31 y 32
(106,260.68 + 116,614.26), lo único que el RDV alcanzó a escribir.

**El arreglo** suma las filas del periodo en vez de leer el TTLS. Es un **no-op
donde la fuente sigue viva**, comprobado contra producción antes de tocar nada:

- Julio de TH SAN AGUSTIN: TTLS 821,273.50 = suma 821,273.50; tx 499 = 499;
  piezas 899 = 899.
- Agosto de GUESS Galerías (su RDV sigue entrando por Power Automate):
  TTLS 570,480.43 = suma 570,480.43; tx 226 = 226; piezas 407 = 407.

**No se movió ni un número de comisión**, a propósito:

- `ttlsCommissionMinimum` se deja intacto: sigue siendo la única fuente del
  mínimo de tienda y es lo que alimenta el alcance.
- La meta **por persona** tampoco se toca (sigue saliendo de `monthlyGoal`), que
  es lo que habría cambiado el alcance en GUESS: su `commissionBasis` es `META`
  y **ninguna** de sus 51 filas de agosto trae `commissionMinimum`, así que ahí
  la comisión se mide contra la meta directamente.

Regresión cubierta en `tests/kpi-period.test.ts` («la meta de tienda del MES
suma el periodo, no el monthlyGoal de cada quien»).

#### ✅ RESUELTO: los acumulados del mes van por mes RETAIL

Aprobado explícitamente por Adrian el 17 de agosto de 2026: **todas las tiendas
trabajan por mes retail**. Los dos escritores de `monthlyGoal`/`monthlySales`
agrupaban por mes natural, así que el **1 de agosto** —que es julio retail—
caía en los dos meses a la vez: 27,246.33 duplicados en TH SAN AGUSTIN y
58,700.47 en GUESS.

- `recalculateMonths` (`lib/kpi-capture.ts`) usa `retailMonthBoundsFor`.
- `applyMonthlyTotals` (`lib/data-source-sync.ts`) agrupa por inicio de mes retail.

El **TTLS del empleado sigue mandando** sobre la meta cuando la hoja lo trae: ya
es el total del mes retail COMPLETO, incluidos los días que el RDV todavía no ha
cargado, y sustituirlo por la suma de lo que va llegando encogería la meta del
mes cada vez que se sincroniza. En GUESS eso deja la meta intacta; lo que se le
corrige es la venta acumulada.

**Backfill hecho solo en agosto** de `clarvex-demo-store` (86 filas), con los
valores previos respaldados en la tabla `_respaldo_kpi_mensual_20260817`.

⚠️ **Junio y julio se dejaron intactos a propósito**: son meses cerrados y ya
pagados. En junio la venta acumulada pasaría de 334,541 a 438,520, porque el
junio retail son cinco semanas (31 may – 4 jul), y eso movería recibos
históricos. Si algún día se decide reescribirlos, que sea una decisión hablada.

#### Por qué estuvo meses invisible

Mientras el RDV vivía, el mes natural era **código muerto**: `applyMonthlyTotals`
prefería el TTLS de la hoja —que ya es retail— y la suma agrupada por mes
natural era solo el camino de respaldo, que nunca se tomaba. El código estaba
mal y el número salía bien.

Solo pudo aflorar cuando la captura sustituyó al RDV, porque `recalculateMonths`
no tiene hoja que preferir: ahí la suma ES la definición. Y aun así lo tapaba el
otro bug —la meta de tienda congelada—, que enseñaba 222,874.94 en vez del
383,083.35 del mes natural. Dos fallos apilados, el de fuera escondiendo al de
dentro.

Es el mismo patrón que ya documenta `CLAUDE.md` con los domingos de asistencia:
«en julio los dos daban los mismos cuatro, por eso el fallo estuvo meses
invisible».

### Totales de tienda en la captura de KPIs (Retool `0.0.12`)

Fila **TOTAL TIENDA** al pie de la tabla de captura: meta, venta, tickets,
piezas, UPT, ticket promedio y alcance, sumados **en vivo** conforme se teclea.
Solo `frontend/components/kpis/KpiTable.tsx` y `frontend/utils/kpi.ts`; no se
tocó el guardado, ni `buildKpiEntries`, ni ninguna función de backend.

- **Suma a TODOS, gerente y subgerente incluidos.** No hay doble conteo: en la
  Cuota Justa cada persona lleva su propia porción y la suma de las cinco da la
  meta de tienda del día (3,269.56 + 0 + 9,808.68 × 3 = 32,695.60, que es
  exactamente la fila `META` del pegado). Ojo si algún día otra marca reparte
  distinto —con la meta de gerencia igual a la de tienda, sumar sí duplicaría.
- El total se calcula construyendo un `KpiDraft` sintético con las sumas
  (`sumDrafts`) y pasándolo por los helpers que ya usaba cada fila: `upt`,
  `avgTicket`, `alcance`, `alcanceColor`. Nada de fórmulas nuevas, así el «—» y
  el semáforo se comportan igual arriba que abajo.

### Recepción por manifiesto en PDF (Retool `0.0.13`)

Llenar la recepción caja por caja son ~22 renglones de tres campos. El PDF que
manda el CEDIS trae **texto de verdad**, no imagen, así que se lee exacto: nada
de OCR.

- `lib/manifest-pdf.ts` — lector puro, sin Prisma, 14 pruebas contra **dos
  manifiestos reales** guardados en `tests/fixtures/`. Endpoint
  `POST /api/admin/capture/inventory/manifest`, que **solo lee**.
- El guardado sigue siendo `POST /api/admin/capture/inventory`, el de siempre:
  leer y guardar son dos pasos a propósito, para poder revisar antes.

**⚠️ Cada página viene DUPLICADA dentro del archivo** (original y copia para
firmas). Sin quitarla, 22 cajas se leen como 44 y el inventario se infla al
doble en silencio. Cortado por dos lados: se descartan las páginas repetidas y
una caja repetida es error.

**Todo se contrasta contra el propio documento.** Si lo leído no da exactamente
el `Num.Cajas` y el `Cant.Total` que el manifiesto declara al pie, no devuelve
nada. Piezas fantasma en el inventario no se notarían hasta el conteo físico.

Reglas del formato, todas con prueba:

- `72.000` son **72 piezas**, no 72 mil: SAP siempre trae tres decimales.
- La entrega va **sin los ceros de la izquierda**: `0081871303` → `81871303`.
- El documento del kardex es el **MANIFIESTO DE CARGA**, no el transporte SAP.
  Lo confirma la hoja de recepción: `Fecha · Caja/Folio · Piezas · Entrega ·
  Manifiesto · Quién recibe · Sobrantes · Faltantes`.
- Una entrega puede venir en varias cajas; la **caja (HU)** es la que es única.
- La **fecha es la del registro de la entrada**, no la de salida del CEDIS que
  trae el PDF. La pone quien recibe.

**⚠️ En la pantalla, «Piezas que entran» se CALCULA**: manifiesto + sobrante −
faltante, y con 0 o menos se bloquea el guardado. Dejarlo manual era la forma
segura de inflar el teórico: anotar «faltan 2» y que entren las del manifiesto
de todos modos. Sobrantes y faltantes se guardan aparte y no tocan el teórico
—las piezas que entran ya son las que de verdad llegaron—, que es la regla que
`CLAUDE.md` fija para el kardex.

### Lectura del reporte diario del POS (18 de agosto de 2026)

Capturar venta, tickets y piezas asesor por asesor es lo más tedioso del día.
El reporte «Productividad del vendedor sin no mercancía» del POS los trae todos,
y de paso el bruto y el descuento con los que sale el margen.

- `lib/pos-productivity.ts` — núcleo puro, sin Prisma ni red: verifica,
  convierte y empareja. 18 pruebas.
- `lib/pos-vision.ts` — lee una **captura de pantalla** con Gemini.
- `POST /api/admin/capture/kpis/pos-report` — junta las dos cosas. **Solo lee.**
  El guardado sigue siendo `POST /api/admin/capture/kpis`, tras la vista previa.

#### Por qué se puede confiar en leer una captura

El reporte trae **cuatro cuentas que deben cuadrar** en cada fila: bruto −
descuento = neto tras descuentos; − devoluciones = neto; unidades ÷ tickets =
prom. unidades; neto ÷ tickets = prom. monto. Se comprueban las cuatro. Si un
dígito se leyó mal, alguna se rompe y la carga **se detiene entera**.

Sin esa red, esto sería teclear a ciegas con pasos extra.

#### Conversiones, verificadas contra la base

- **Venta = «Neto Ventas» ÷ 1.16.** El POS la da con IVA y Clarvex la guarda sin.
  El 8 de agosto: 17,697.16 del reporte = 15,256.17 capturados.
- **Bruto y descuento se guardan CON IVA**, tal cual. También verificado: bruto
  − descuento = neto × 1.16. Al margen el IVA no le afecta, es un cociente.
- Tickets = «Ticket conteo». Piezas = «Unidades Vendido» (brutas; las
  devoluciones vienen aparte, como las quiere el kardex).

#### Emparejar nombres: por apellido y por PREFIJO

El visor **corta** los nombres (`POPOCA, WAIRA ZITLAL`) y **estropea la Ñ**
(`TREVIÃO` por TREVIÑO), así que comparar por igualdad no sirve. Se comparan
cinco letras, o el apellido entero si es más corto. Ojo con Alonso: en el POS es
*Eduardo Alonso Treviño*.

⚠️ Si un apellido encaja con dos personas **no se elige**: colgarle la venta del
día a quien no es le mueve el alcance y la comisión a dos personas a la vez.

#### Lo aprendido peleando con el modelo

- **El esquema se MANDA a Gemini**, no solo se valida al volver. Sin él, y con
  el razonamiento apagado, devolvía JSON roto: se comía una llave de cierre y
  fundía dos vendedores en uno. Los números bien, la estructura no.
- **Sin razonamiento** (`thinkingBudget: 0`): es transcribir, no resolver.
  `gemini-2.5-flash` acierta pero se pasaba de los 45 s; `gemini-3.1-flash-lite`
  leyó las cuatro filas exactas en **11 s**. Configurable con `POS_VISION_MODEL`.
- **Gemini devuelve 503 cuando está saturado** — pasó dos veces en una tarde. Se
  reintenta una vez antes de mandar a teclear a mano.
- Groq **no tiene modelos de visión** en esta cuenta; por eso este módulo va por
  Gemini y aparte de `lib/ai/*`, que es el chat del copiloto.

#### Puerta PDF: el mismo lector, sin extractor propio

Gemini lee el PDF nativo y sale **más exacto y más rápido** que la captura
(7.6 s contra 11). Es el camino recomendado.

No se le escribió un lector propio como al manifiesto porque este reporte va
**rotado 90°** y su texto usa fuentes subconjunto, cada una con su tabla de
glifos: fusionarlas da 40 conflictos y los nombres salen destrozados
(«REBED,P.bZELPDC.DB» por REYES, ITZEL SAIDY). Sería un extractor de PDF entero
para empeorar lo que ya funciona.

#### Margen diario y el candado contra la doble captura

El reporte trae bruto y descuento por asesor, así que el margen se captura **día
a día** y la semana se arma sumando. `POST /api/admin/capture/kpis` los acepta;
van **juntos o no van**, y ausentes no tocan la fila.

⚠️ **Las dos formas de capturar el margen no se mezclan en una semana.** El
semanal vive en la **fila ancla** (el primer día lleva el total, el resto queda
`null`). Si a esa semana se le añaden los importes de cada día, la lectura suma
las dos cosas y el descuento sale inflado — y el margen es un TECHO, así que
pasarse se lee como que la tienda descontó de más.

La columna **`Kpi.discountDaily`** distingue una fila de la otra:

- `lib/kpi-capture.ts` se niega si la semana ya trae el margen semanal.
- `lib/discount-capture.ts` se niega si la semana ya viene por días.

Se arrancó limpio en la **semana 33**, que no tenía margen capturado.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

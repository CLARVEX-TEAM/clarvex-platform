---
name: CLARVEX Team — Papel
description: Sistema visual Operate para consultar la jornada y actuar desde un teléfono, con cifras claras y acento funcional.
colors:
  papel-fondo: "#F7F5F0"
  papel-panel: "#F0EEE8"
  papel-card: "#FFFFFF"
  papel-line: "#E3DFD6"
  papel-ink: "#15171C"
  papel-muted: "#6B6F7A"
  papel-accent: "#2740C8"
  papel-fondo-dark: "#15171C"
  papel-panel-dark: "#1D2029"
  papel-card-dark: "#23262F"
  papel-line-dark: "#262A35"
  papel-ink-dark: "#F2F1ED"
  papel-muted-dark: "#9B9FAC"
  papel-accent-dark: "#6E8BFF"
  success: "#22C55E"
  warning: "#F59E0B"
  danger: "#EF4444"
  info: "#0EA5E9"
  on-accent: "#FFFFFF"
  desktop-accent: "rgb(var(--desk-accent))"
  desktop-accent-quiet: "rgb(var(--desk-accent-quiet))"
  desktop-on-accent: "rgb(var(--desk-on-accent))"
typography:
  display:
    fontFamily: "var(--font-geist), ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: "2.25rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.04em"
    fontFeature: '"tnum"'
  desktop-display:
    fontFamily: "var(--font-geist), ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: "clamp(2.125rem, 4.2vw, 4.25rem)"
    fontWeight: 725
    lineHeight: 1.03
    letterSpacing: "-0.04em"
    fontFeature: '"tnum"'
  login-pin:
    fontFamily: "var(--font-geist), ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: "2rem"
    fontWeight: 650
    lineHeight: 1
    letterSpacing: "0.48em"
    fontFeature: '"tnum"'
  headline:
    fontFamily: "var(--font-geist), ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.333
    letterSpacing: "-0.03em"
  title:
    fontFamily: "var(--font-geist), ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.556
    letterSpacing: "-0.025em"
  body:
    fontFamily: "var(--font-geist), ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.429
  label:
    fontFamily: "var(--font-geist), ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.333
  eyebrow:
    fontFamily: "var(--font-geist), ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 600
    lineHeight: 1.45
    letterSpacing: "0.14em"
  metric-small:
    fontFamily: "var(--font-geist), ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.333
    letterSpacing: "-0.03em"
    fontFeature: '"tnum"'
  metric-store:
    fontFamily: "var(--font-geist), ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: "1.875rem"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.03em"
    fontFeature: '"tnum"'
rounded:
  control: "12px"
  login-control: "14px"
  card: "16px"
  desktop-goal: "12px"
  desktop-control: "8px"
  desktop-queue: "6px"
  desktop-period: "5px"
  card-shared: "20px"
  login-shell: "16px"
  sheet: "32px 32px 0 0"
  pill: "9999px"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "20px"
  "6": "24px"
  "7": "28px"
  "8": "32px"
  "11": "44px"
  "12": "48px"
  "13": "52px"
  "14": "56px"
  "16": "64px"
  "20": "80px"
components:
  card-operate:
    backgroundColor: "{colors.papel-card}"
    textColor: "{colors.papel-ink}"
    rounded: "{rounded.card}"
    padding: "16px"
  card-sales:
    backgroundColor: "{colors.papel-card}"
    textColor: "{colors.papel-ink}"
    rounded: "{rounded.card}"
    padding: "20px"
  quick-action:
    backgroundColor: "{colors.papel-card}"
    textColor: "{colors.papel-ink}"
    rounded: "{rounded.card}"
    padding: "0 14px"
  button-primary:
    backgroundColor: "{colors.papel-accent}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.pill}"
    padding: "0 16px"
    height: "48px"
  button-secondary:
    backgroundColor: "{colors.papel-card}"
    textColor: "{colors.papel-accent}"
    rounded: "{rounded.pill}"
    padding: "0 16px"
    height: "48px"
  input-field:
    backgroundColor: "{colors.papel-panel}"
    textColor: "{colors.papel-ink}"
    rounded: "{rounded.control}"
    padding: "12px"
    height: "48px"
  select-trigger:
    backgroundColor: "{colors.papel-panel}"
    textColor: "{colors.papel-ink}"
    rounded: "{rounded.card}"
    padding: "0 16px"
    height: "56px"
  desktop-sales:
    backgroundColor: "{colors.papel-card}"
    textColor: "{colors.papel-ink}"
    rounded: "{rounded.card}"
    padding: "clamp(20px, 2.4vw, 32px)"
  desktop-goal:
    backgroundColor: "{colors.papel-panel}"
    textColor: "{colors.papel-ink}"
    rounded: "{rounded.desktop-goal}"
    padding: "14px 16px"
  desktop-metric-band:
    backgroundColor: "{colors.papel-card}"
    textColor: "{colors.papel-ink}"
    rounded: "{rounded.card}"
  login-shell:
    backgroundColor: "{colors.papel-card}"
    textColor: "{colors.papel-ink}"
    rounded: "{rounded.login-shell}"
    padding: "clamp(24px, 4vw, 36px)"
    maxWidth: "440px"
  login-field:
    backgroundColor: "{colors.papel-panel}"
    textColor: "{colors.papel-ink}"
    rounded: "{rounded.login-control}"
    padding: "0 16px"
    height: "56px"
  login-pin-field:
    backgroundColor: "{colors.papel-panel}"
    textColor: "{colors.papel-ink}"
    rounded: "{rounded.login-control}"
    padding: "0 12px 0 24px"
    height: "64px"
  login-action:
    backgroundColor: "{colors.papel-accent}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.login-control}"
    padding: "0 16px"
    height: "52px"
    disabledOpacityDark: 0.82
  badge-progress:
    backgroundColor: "rgb(var(--ch-volt) / 0.10)"
    textColor: "{colors.papel-accent}"
    rounded: "{rounded.pill}"
    padding: "4px 10px"
  nav-bottom:
    backgroundColor: "rgb(var(--ch-card) / 0.92)"
    textColor: "{colors.papel-ink}"
    rounded: "{rounded.pill}"
    padding: "6px"
    maxWidth: "max-content"
    itemSize: "44px"
    iconSize: "20px"
    offsetBottom: "calc(12px + var(--safe-bottom))"
    backdropFilter: "blur(18px) saturate(140%)"
---

# Design System: CLARVEX Team — Papel

## Overview

**Creative North Star: "La jornada en una mirada"**

El rediseño es un sistema **Operate exclusivo de la PWA**: la persona abre la aplicación instalada en piso de venta, entre clientes e interrupciones, y debe entender su situación antes de decidir qué hacer. El acabado toma la claridad editorial de Apple Music, la lectura de cifras de Revolut y la densidad controlada de Linear, sin copiar sus piezas ni convertir la portada en un panel analítico. La APK conserva su interfaz anterior y no hereda este rediseño.

La composición sigue una secuencia fija: perfil y notificaciones; saludo y venta con progreso; dos KPIs; cuatro accesos rápidos; encabezado y primer pendiente; dock flotante de navegación. Los estados antes del turno, durante la jornada, cierre y descanso cambian el contenido, no la estructura. Jornada, tienda, plan, correcciones y mañana continúan debajo.

«Mi día» es la portada de la APK y de la PWA instalada; ambas consumen la misma jornada real, pero solo la PWA usa esta jerarquía rediseñada. La APK renderiza `components/my-day/MiDiaNativo.tsx` con su composición anterior. Una pestaña normal sigue abriendo Manager o Advisor como portada, y `/mi-dia` permite consultar directamente la experiencia PWA en responsive. Las acciones que requieren firma de Android no se muestran como disponibles en la PWA, y su dock flotante de cinco destinos conserva el vocabulario visual propio de la web instalada.

**Noche de tienda.** Del 1 de diciembre al 5 de enero (hora de Monterrey), la bienvenida y la confirmación del PIN de Team usan el cielo tinta de la tienda. La portada de Mi día, asesoría, gerencia y escritorio reserva una franja con el saludo y el escaparate. En Mi día los destellos de meta necesitan una venta capturada con objetivo positivo y conexión. No añadir adornos encima de las cifras, del teclado ni de los controles. El 24 y el 25 cambia el saludo, el 31 se despide el año y el 1 de enero empieza la felicitación de Año Nuevo. El día 6 vuelve la presentación normal. El movimiento reducido conserva la escena estática.

En las vistas de teléfono con navegación, la serie de luces ocupa una fila propia bajo el título. Cada arco tiene siete luces. La villa nevada queda debajo de los datos de la jornada y el acebo acompaña al mes, los accesos y los estados vacíos. En escritorio la serie solo aparece con espacio suficiente (desde 1280 px). Estas decoraciones se ocultan al imprimir.

La APK y la PWA comparten la bienvenida y el saludo. Siete muestra «clarvex» en tinta sobre lila o en blanco sobre tinta, con la letra del día en naranja. Se mantiene el teclado propio de cada plataforma y una sola columna de hasta 440 px.

El dashboard de escritorio aplica el mismo principio con mayor densidad: el banner azul se sustituye por una tarjeta neutra de venta, la meta vive en un panel recesivo y seis métricas forman una banda con divisores. Una cifra domina cada contexto; el azul queda para la acción, selección y progreso. Este vocabulario se reutiliza en Equipo, Horarios, KPIs y Conteos.

Las portadas móviles Manager y Advisor eliminan ShineBorder y beam sin perder métricas ni accesos. En escritorio, `operacion.module.css` comparte la misma elevación baja entre hojas, barras, resúmenes y días; Equipo, Horarios, Conteos y KPIs quedan bajo esa regla común. La recuperación de PIN de la PWA adopta la superficie neutra del sistema y la revisión independiente cerró en `ship`, sin bloqueos.

La saturación se evita por presupuesto de atención, no por reducir el contraste: la portada prioriza **una venta, dos KPIs, cuatro accesos y el primer pendiente**. Pendientes puede reunir hasta tres filas dentro de un solo contenedor, pero no las convierte en módulos rivales; el resto se consulta con «Ver todos». Una sola tarjeta azul presenta la jornada; no hay una rejilla de tarjetas de acento ni adornos que compitan con la siguiente acción.

**Key Characteristics:**
- Lectura operativa móvil, con una sola cifra dominante por contexto.
- Superficies neutras, borde fino y elevación baja; el vidrio se reserva para lo que flota.
- Una tarjeta azul para la jornada; el resto del azul se limita a acciones, selección, enlaces y progreso.
- Geist, cifras tabulares y jerarquía por tamaño y peso antes que por color.
- Login PWA con una tarjeta única centrada en ambos ejes y todos los pasos sobre la misma superficie, en móvil y escritorio.
- Dashboard neutro con una cifra dominante y métricas agrupadas por divisores, extensible a los demás módulos de escritorio.
- Efectos acotados a Mi día PWA: brillo del resumen, cifras animadas y presentación breve del clima; el resto de la operación evita coreografía decorativa.
- Estados honestos: ausencia de captura, cero real, descanso y falta de meta no se confunden.

## Colors

La superficie nace de los canales `--ch-*` definidos en `app/globals.css` y activados por `[data-surface="papel"]`. El frontmatter es la referencia normativa; en componentes se consumen los nombres semánticos `void`, `panel`, `card`, `line`, `ink`, `muted` y `volt`.

### Primary
- **Azul Papel / Azul noche** (`papel-accent` / `papel-accent-dark`): enlaces, botón primario, iconos de acción, selección, porcentaje y barras de avance. En oscuro se eleva la luminosidad para conservar su lectura, no para aumentar su presencia.
- **Azul de escritorio** (`desktop-accent`): acción primaria, enlace, selección de periodo y progreso; `desktop-accent-quiet` cubre selección suave y `desktop-on-accent` su texto. No se sustituye por un hex local.

### Neutral
- **Papel** (`papel-fondo`): lienzo cálido de día; evita el blanco clínico sin convertirse en beige decorativo.
- **Panel** (`papel-panel`): campos, carriles de progreso, iconos y estados neutros recesivos.
- **Tarjeta** (`papel-card`): superficie principal de lectura y agrupación.
- **Línea** (`papel-line`): bordes y divisores; estructura antes que sombra.
- **Tinta** (`papel-ink`): cifras, títulos y contenido primario.
- **Secundario** (`papel-muted`): metadatos y explicaciones; no sustituye al contenido primario.
- **Noche** (`papel-fondo-dark`, `papel-panel-dark`, `papel-card-dark`, `papel-line-dark`, `papel-ink-dark`, `papel-muted-dark`): inversión tonal completa, no un filtro sobre la versión clara.

### Semantic
- **Éxito** (`success`): confirmación y aprobación, acompañado de texto o icono.
- **Advertencia** (`warning`): aviso offline y estados que requieren atención.
- **Peligro** (`danger`): errores, rechazo y contador de notificaciones.
- **Información** (`info`): confirmaciones de cola o sincronización.

### Contrast reviewed
- **Celda actual de Equipo:** `bg-[rgb(var(--desk-accent-quiet))]` con `text-ink`; medido 15.42:1 en claro y 12.94:1 en oscuro. El encabezado del día añade `text-accent` y «(hoy)» para lector de pantalla, por lo que el estado no depende solo del fondo.
- **Sobre acento:** `--desk-on-accent` sobre `--desk-accent` conserva 5.55:1 en claro y 7.23:1 en oscuro. No sustituirlo por `ch-ink` en oscuro: esa combinación queda en 2.40:1.
- **Texto general:** `ink` sobre lienzo alcanza 16.90:1 en claro y 17.38:1 en oscuro; `muted` 5.37:1 y 6.53:1; `desk-ink-2` 9.59:1 y 10.68:1.
- **Jornada azul PWA:** blanco sobre `#1458bd` alcanza 6.645:1; texto secundario blanco al 80 % alcanza 4.863:1 y supera AA también sobre esa superficie en ambos temas.
- **Estados:** success 4.96:1/8.78:1, warn 4.63:1/10.23:1 y danger 5.28:1/6.46:1, en claro/oscuro respectivamente. Estos ratios pertenecen a los pares definidos en `desktop.css`; no se extrapolan a opacidades o combinaciones nuevas sin volver a medir.

**The Functional Accent Rule.** El azul comunica que algo es accionable, está seleccionado o expresa avance. La excepción es la única tarjeta de jornada de Mi día PWA, donde el azul `#1458bd` identifica el resumen principal sin convertir el resto de la pantalla en una escena de acento. Fuera de esa tarjeta no se usa como gran fondo, aura permanente ni recurso para hacer “premium” una tarjeta. El botón primario sí es azul; las acciones secundarias vuelven a tarjeta, borde y tinta.

## Typography

**Display Font:** Geist autoalojada mediante `next/font`, con la pila sans del sistema como respaldo.

**Body Font:** la misma familia; no hay una segunda tipografía para crear jerarquía.

**Character:** sans funcional, peso 600 en cifras y títulos, tracking cerrado solo en tamaños grandes. `font-feature-settings: "tnum"` y `tabular-nums` mantienen estables importes, porcentajes, horas y KPIs.

### Hierarchy
- **Venta de escritorio** (`clamp(2.125rem, 4.2vw, 4.25rem)`, 725, line-height 1.03, tracking −0.04 em): única cifra dominante del dashboard.
- **PIN y confirmación del login PWA** (32 px, 650, line-height 1, tracking 0.48 em; 0.40 em hasta 480 px): campo nativo de contraseña con cifras tabulares, centrado y sin puntos animados. No existe una jerarquía editorial paralela.
- **Display** (36 px, 600, tracking −0.04 em): venta personal o cuenta regresiva. Una por resumen.
- **Métrica de tienda** (30 px, 600, tracking −0.03 em): venta de tienda, separada de la cifra personal.
- **Saludo y KPI** (24 px, 600): bienvenida y valores de Tickets/Prendas.
- **Título de sección** (18 px, 600): Accesos rápidos, Pendientes, Jornada y Plan.
- **Cuerpo** (14 px): detalle operativo, enlaces y texto de filas.
- **Etiqueta** (12 px): metadatos y acciones secundarias; nunca para ocultar información esencial.
- **Versalita** (11 px, tracking 0.14–0.16 em): rótulos breves como «La tienda hoy» y «Mañana».

La cabecera compartida bajo Papel usa 1.35 rem para el título y 12 px para el subtítulo; oculta el eyebrow repetitivo de marca y elimina el degradado del texto.

En el dashboard, la introducción usa 30 px/675 y los títulos de sección 16 px/675. El cuerpo operativo y las etiquetas usan 13 px, las métricas 20 px/675 y las pistas 11 px/450; los pesos 525, 550 y 625 completan metadatos y tablas. Estos tamaños y pesos preexistentes, aunque el detector los marque como advisories, son decisiones deliberadas de densidad tipográfica de escritorio, no defectos funcionales.

## Layout

`AppFrame` limita la columna móvil a **448 px**, con **16 px** laterales, **12 px** superiores y un despeje inferior de **80 px + `--safe-bottom`**. La cabecera comparte esa medida y respeta las áreas seguras publicadas por Android o `env()` fuera del contenedor. La píldora PWA se centra de forma independiente con `width: max-content` y `max-width: calc(100% - 24px)`; mide 274 × 58 px con cinco destinos separados 10 px y se separa del borde inferior `12 px + var(--safe-bottom)`. No vuelve a ser una barra pegada ni hereda el máximo de 448 px.

La entrada usa los colores de la marca solo dentro de la tarjeta. La superficie clara es #FBFAF7 con acciones en #214AD9. La oscura es #081228 con acciones en #A6D9FF y texto #061731. El espacio superior e inferior incluye las barras del dispositivo. En pantallas bajas se reduce la cabecera y se permite desplazar el contenido.

Las áreas seguras se suman siempre a una base: escritorio `40/22 px`, tableta `32/20 px` y móvil `24/18 px`, mediante `calc(base + var(--safe-top))` y `calc(base + var(--safe-bottom))`.

El dashboard es un contenedor de consulta propia (`container-type: inline-size`) con separación de 16 px. Su rejilla inicial coloca Venta a todo lo ancho; Tendencia junto a Atención; Equipo junto a Celebraciones. En el corte responsive revisado alrededor de 1200 px, implementado como `@container (max-width: 70rem)` —1120 px con raíz de 16 px—, **Equipo y Celebraciones pasan cada uno a ancho completo**. A 48 rem la composición queda en una columna y las seis métricas pasan de seis a tres columnas.

Equipo quedó aprobado además en un viewport de 1200 px: es una validación de ancho, no un breakpoint nuevo. Su matriz semanal conserva 940 px mínimos dentro de scroll horizontal cuando hace falta; las hojas operativas usan padding fluido de 16 a 28 px y los resúmenes se adaptan con `auto-fit` y mínimos de 144 px.

El ritmo se apoya en múltiplos de 4 px. Las separaciones dominantes son **12 px** entre tarjetas y accesos, **16 px** entre módulos de la portada y **24 px** antes de contenido secundario. Venta, tienda y mañana usan **20 px** internos; KPIs y tarjetas compartidas usan **16 px**.

- Venta ocupa todo el ancho; Tickets y Prendas forman una sola pareja a dos columnas con 12 px de separación.
- Accesos rápidos es una cuadrícula 2 × 2; cada destino mide al menos 68 px de alto.
- Pendientes agrupa filas de al menos 64 px en un contenedor con divisores, no una tarjeta por tarea.
- Los controles táctiles parten de 44 px; botones e inputs llegan a 48 px y el selector a 56 px.
- El texto largo se trunca dentro de contenedores `min-w-0`; no se permite que una tienda, tarea o nombre desplace las acciones.

Al extender a escritorio se conservan roles, ritmo y jerarquía, pero no la columna de 448 px ni la cuadrícula móvil como molde rígido. La densidad debe responder al ancho disponible sin convertir cada dato en una tarjeta nueva.

## Elevation & Depth

La profundidad es híbrida y contenida. El borde define las superficies; una sombra baja refuerza los grupos principales; la elevación perceptible pertenece a navegación, hojas y diálogos. La cabecera Papel es opaca, sin desenfoque ni sombra. El fondo animado, los meteoros y la retícula quedan apagados.

### Shadow Vocabulary
- **Grupo operativo** (`0 3px 12px rgb(15 23 42 / 0.04)`): KPIs, accesos, pendientes, tienda, mañana y tarjetas del dashboard; también la elevación común de `.sheet`, `.toolbar`, `.summary` y `.day` en las vistas de operación.
- **Resumen principal** (`0 8px 24px rgb(20 88 189 / 0.20)`): una sola tarjeta azul de jornada; la sombra toma el color de la superficie y no se repite en los KPIs.
- **Grupo de trabajo** (`0 8px 22px rgb(20 21 26 / 0.07)`): Jornada, corrección y revisión.
- **Flotante** (`0 8px 28px rgb(0 0 0 / 0.18)`): vocabulario heredado para barras flotantes.
- **Dock PWA** (`0 12px 36px rgb(15 23 42 / 0.14)`; oscuro `0 14px 40px rgb(0 0 0 / 0.38)`): sombra suave de la superficie flotante, con desenfoque de 18 px y saturación de 140 % solo por estar sobre el contenido.
- **Heredada Papel** (`papel-elev`): `0 1px 2px rgb(7 31 71 / 0.06), 0 10px 28px rgb(7 31 71 / 0.10)`; disponible, no obligatoria para cada tarjeta.
- **Login shell PWA** (`0 16px 48px rgb(15 23 42 / 0.08)`): única tarjeta de formulario; hasta 480 px baja a `0 12px 36px rgb(15 23 42 / 0.06)`. No hay una sombra separada para relato o preview.

**The Quiet Surface Rule.** No elevar todo para crear riqueza. Si una superficie no flota, primero usar `card` + `line`; la sombra nunca debe competir con la cifra ni duplicar el lenguaje de un diálogo.

## Shapes

- **Tarjetas del piloto:** curvas de 16 px, suficientes para suavizar sin convertir cada bloque en pastilla.
- **Tarjetas compartidas `.app-card`:** 20 px bajo Papel; no confundir este radio con el de las tarjetas específicas del resumen.
- **Controles e iconos internos:** 12 px; los campos conservan esa escala más precisa.
- **Login PWA:** 16 px para la única tarjeta en todos los tamaños; campos y botones usan 14 px. El avatar de bienvenida usa 22 px; ya no existen teclas propias en esta variante.
- **Escritorio:** tarjetas de 16 px, meta de 12 px, botones/avisos de 8 px, filas/badges/avatar de 6 px y opción de periodo de 5 px. Estos radios preexistentes, incluidos los advisories del detector, forman la escala deliberada del dashboard; no son defectos funcionales.
- **Botones, badges y carriles:** completamente redondeados. **Navegación PWA:** píldora flotante con destinos circulares de 44 px; no se trata como una barra pegada al borde.
- **Hoja inferior:** 32 px solo en las esquinas superiores.
- **Bordes:** 1 px con `line`; divisores internos en listas, no contornos dobles.

## Components

### Cabecera y navegación
- **AppHeader:** perfil de 36 px, título y subtítulo a la izquierda, campana de 44 px a la derecha. Es sticky, compacta al hacer scroll y mantiene el subtítulo solo cuando hay espacio. El contador usa peligro + número.
- **Barra inferior de APK (`BarraTelefonoApk`):** píldora flotante con Mi día, Conteos, Escanear, KPIs cuando está habilitado y Todo. Cada destino mide 44 px, usa `aria-label` y `aria-current`; el activo combina fondo neutro, tinta e icono reforzado. Escanear es tinta sobre tarjeta y muestra aro cuando está activo. No se dibuja en kiosco. La navegación Android no cambió con el dock PWA.
- **Píldora flotante PWA:** `components/ui/BarraTelefonoWeb.tsx` y las reglas `.pwa-nav*` de `app/pwa.css` centran una cápsula de ancho automático a `12 px + var(--safe-bottom)` del borde inferior. Usa fondo `card` translúcido —92 % en claro y 94 % en oscuro—, borde fino `line`, radio completo y sombra suave. El blur de 18 px con saturación de 140 % está justificado únicamente por ser una superficie flotante.
- **Destinos PWA:** Inicio, Ventas, Conteos, Chat y Más conservan sus rutas, la condición `kpisEnabled`, la navegación oculta en kiosco y el retorno a Mi día. Inicio abre `/mi-dia` cuando la PWA está instalada y `/manager` o `/advisor` en una pestaña normal; Mi día conserva el estado activo de Inicio. Plan salió de la navegación y del catálogo general, pero su ruta interna sigue disponible desde Mi día y notificaciones.
- **Enlaces y activo PWA:** cada enlace mide 44 × 44 px, con icono de 20 px, `aria-label` y `aria-current="page"`. No hay etiquetas visibles. El destino activo muestra un círculo neutro con tinta y trazo reforzado a 2.2, siguiendo la selección de la APK en vez del antiguo cuadrado azul.
- **Validación de navegación:** la píldora mide 274 × 58 px, con 10 px entre destinos y 12 px de separación inferior. La sonda con CSS real comprobó 360, 400 y 900 px, ambos temas, una sola selección, nombres accesibles y ausencia de overflow. Pasaron 18 pruebas de accesos/rutas/áreas seguras y ESLint de los archivos afectados. TypeScript y build quedaron verdes en CI antes de publicar `c275620`. Capturas locales: `.impeccable/review/nav-mobile-light.png`, `.impeccable/review/nav-mobile-dark.png` y `.impeccable/review/nav-desktop.png`. Publicado en producción.

### ResumenDelDia
- **Venta:** tarjeta azul `#1458bd` de 16 px y 20 px internos, con texto blanco y `ShineBorder` de 16 s. La cifra domina y usa `AnimatedNumber`; meta/restante explica; porcentaje y barra solo existen si hay meta mayor que cero.
- **Momentos:** antes muestra cuenta regresiva; durante y cierre muestran venta; descanso sustituye la cifra por «Descansas». La altura mínima de 104 px evita saltos.
- **KPIs:** exactamente Tickets y Prendas en la portada, con `TicketCheck`, `ShoppingBag`, UPT como detalle de Tickets y cifras animadas. Horarios, Pendientes y Comunicados usan `CalendarDays`, `ListTodo` y `BellRing`; Conteos conserva `Boxes`.
- **Clima:** chip opcional, nunca bloquea la jornada ni introduce una segunda jerarquía visual. En la primera carga puede presentar `ClimaIntro` dentro de la tarjeta durante unos dos segundos; desaparece sin ocultar permanentemente ningún dato.
- **Movimiento reducido:** la entrada del clima no se monta y los números aparecen directamente en su valor final; el brillo continuo también se detiene.
- **Validación:** 400/900 px en claro y oscuro, escritorio y movimiento reducido, sin overflow ni excepciones. Capturas `.impeccable/review/mi-dia-pwa-light.png`, `mi-dia-pwa-dark.png`, `mi-dia-pwa-desktop.png` y `mi-dia-pwa-intro.png`; 27 pruebas pertinentes y ESLint aprobados. TypeScript y build quedaron verdes en CI antes de publicar `c275620`. Publicado en producción.

### Accesos y pendientes
- **Quick:** destino de 68 px con icono de 36 px sobre azul al 10 %, título y una sola línea de detalle. Solo Horarios, Pendientes, Comunicados y Conteos.
- **Pendientes:** filas con título, prioridad/fecha y chevron. La acción «Ver todos» es enlace azul con área mínima de 44 px. Sin pendientes se ofrece la siguiente acción real, no un vacío ornamental.

### TarjetaTienda
- Es exclusiva de gerencia y permanece separada del resumen personal: «cómo voy yo» y «cómo va la tienda» nunca compiten por la misma cifra grande.
- Sin captura muestra una explicación, no `$0.00`. Sin meta no dibuja porcentaje ni barra.
- Tickets, piezas y UPT se alinean tras un divisor. Las barras del equipo comparan contra la mayor venta, no contra la meta; la persona actual se distingue con azul pleno y las demás con azul atenuado.

### Jornada, plan y Manana
- **Jornada:** Turno, Uniforme y Asistencia comparten una superficie con filas de 64 px. Calendario y Corregir son acciones puntuales; Checklist y Dispositivos solo aparecen por capacidad.
- **Plan:** lista abierta, filas de 56 px y estado completado con check + texto tachado, no solo verde.
- **Manana:** tarjeta neutra que solo aparece con turno cargado. Distingue trabajo, inventario y descanso; el uniforme se muestra únicamente si se trabaja. Nunca inferir descanso de datos ausentes.

### Checklist
- **Del día a la noche**, igual en la APK, la PWA y el celular de la tienda. Una línea une los puntos en orden: la apertura sobre el fondo de la pantalla y el cierre sobre tinta #1B1035 hasta el borde de abajo. Los estilos viven en `app/checklist/checklist.module.css`.
- **Un solo punto abierto:** el siguiente pendiente o el que se toque. El círculo de 44 px completa un pendiente; uno hecho solo se deshace abriéndolo.
- **Documentos:** «Enviar PDF» se ofrece también con el punto cerrado, porque escaneado no significa enviado.
- **Asistencia AXO:** franja con «Abrir Forms»; al abrirlo se despliega «Registrar como enviado».
- **Color:** en la noche y en el tema oscuro, la acción es lila #C9B6FF con texto de tinta.

### Login

- **Entrada.** La cabecera y la apertura comparten `MarcaClarvex`. Las siete letras aparecen en orden cada 90 ms. A los 1100 ms empieza a encenderse la de hoy y termina a los 1420 ms. La palabra se queda quieta, la salida empieza a los 1720 ms y la apertura se retira a los 2100 ms; no captura toques. Se anima una vez por sesión y se omite con movimiento reducido y en verificaciones públicas. El día se obtiene en el navegador con `diaDeMarca` en hora de Monterrey, desde la c del domingo hasta la x del sábado.
- **Color.** Papel #FBFAF7, tinta #1B1035, lila #C9B6FF y acciones violetas #5B2FC0 con texto blanco. En oscuro, los enlaces usan lila. El naranja #FF4A1C se reserva al día y al ícono. Un contorno de tinta separa el naranja del lila.
- **Pasos.** Las dos plataformas comparten `LoginShell`, número de empleado y saludo. La cabecera se mantiene al pasar al saludo y se compacta en el ícono de la x junto a la palabra para el PIN, el perfil, el correo y la confirmación. Antes de autenticar solo se muestra el nombre. La huella se ofrece cuando está registrada.
- **Controles.** Campo de 56 px y acciones de 54 px en la bienvenida. Los errores usan texto con `role="alert"` y se conserva el pie legal. La acción de volver limpia los dígitos.
- **Firma.** Tras validar el PIN, las dos mitades de la x blanca sobre naranja y una palomita sobre lila acompañan al primer nombre durante 650 ms. Con movimiento reducido se pasa directamente al correo pendiente o a la portada habitual. No se muestra durante el alta, al usar huella ni al fallar el PIN.
- **Teclado.** La PWA conserva campos de contraseña de cuatro dígitos y el teclado del dispositivo. Android usa `nativo/PinStep.tsx` con puntos y teclado numérico para introducir y confirmar el PIN. Se mantienen los flujos de correo, perfil y recuperación de cada plataforma.

### Dashboard de escritorio
- **Venta neutra:** la tarjeta principal usa `card`, borde `line`, 16 px y la sombra de Grupo operativo; no vuelve al banner azul. Venta y meta se reparten en dos columnas, con padding fluido de 20 a 32 px, y la cifra puede crecer sin una segunda métrica rival.
- **Meta recesiva:** panel con fondo `panel`, radio de 12 px y padding 14/16 px. El carril mide 6 px y solo el relleno usa `--desk-accent`; alcance y diferencia se expresan también en texto. Sin captura o sin meta no se inventa progreso.
- **Banda de métricas:** Tickets, Unidades, UPT, Conversión, Ticket promedio y AUR comparten un solo `<dl>`. Cada celda tiene borde superior y divisores laterales, no una tarjeta propia; valores de 20 px y pistas recesivas conservan la lectura tabular.
- **Módulos siguientes:** Tendencia, Atención, Equipo y Celebraciones usan tarjetas de 16 px, padding de 18 px y elevación baja. Las filas de atención miden 44 px; periodo, tablas y badges conservan los radios documentados.
- **Regla de continuación:** Equipo, Horarios, KPIs y Conteos deben reutilizar una cifra dominante por contexto, superficies neutras, azul funcional y métricas agrupadas con divisores. No traducir esa densidad en una rejilla de tarjetas independientes.

### Vistas operativas y recuperación
- **Portadas Manager/Advisor:** conservan venta, métricas, accesos y contenido de rol, pero eliminan ShineBorder y beam. La información y la acción vuelven a mandar sobre el efecto; no reintroducir un borde animado para distinguir la tarjeta principal.
- **Superficie de operación:** `.sheet`, `.toolbar`, `.summary` y `.day` comparten `card`, `line`, 16 px y elevación baja. La navegación seleccionada usa acento + `desk-accent-quiet`; el día actual puede añadir borde y marca interior de 3 px sin elevar la tarjeta.
- **Equipo/Horarios/Conteos/KPIs:** reutilizan esa superficie común y las métricas agrupadas. En Equipo, el día actual de cada celda usa `desk-accent-quiet`; la tabla conserva scroll horizontal en lugar de comprimir turnos o nombres.
- **Recuperación:** solicitud y token usan una columna máxima de 384 px, tarjeta de 16 px con 24 px internos y la sombra de Resumen principal. Fondo `panel`, superficie `card`, foco azul y errores/avisos con texto e icono; no hay fondos con degradado decorativo.
- **DesktopLock, excepción actual:** el archivo conserva una superficie oscura dedicada y acentos heredados —gradiente de avatar y halos en PIN/botones—. No se promueven como tokens ni como referencia para nuevas tarjetas neutras; al extender el bloqueo se debe converger a `card`, `line`, `ink` y acento funcional en vez de amplificarlos.
- **Extensión:** cualquier módulo restante debe heredar superficie, elevación, contraste y estados textuales antes de pensar en animación. Una vista operativa no necesita ShineBorder, beam, glow ni gradiente para demostrar jerarquía.

### Botones, campos y estados
- **Primario:** azul, texto blanco, altura mínima de 48 px, forma de píldora y una sola acción dominante por contexto. `success` usa verde; `danger` es contorno rojo; `glass` es contorno azul; `ghost` vuelve a neutro.
- **Loading/success/disabled:** spinner o check sustituye el icono, el botón se bloquea y disabled reduce opacidad sin eliminar el foco del resto de la interfaz.
- **Inputs:** panel, borde `line`, 12 px de radio y 48 px mínimos. `AppSelect` usa 56 px, foco con anillo azul y hoja inferior de opciones de 56 px.
- **Loading de página:** bloques que reproducen la composición; el resumen reserva 104 px. El `Skeleton` compartido usa shimmer, sujeto a movimiento reducido.
- **Error:** mensaje explícito y Reintentar. **Offline:** aviso ámbar + icono + copia de última jornada. **Cola:** aviso informativo de envío posterior. Ninguno se comunica solo por color.

### Movimiento y respuesta
- `AppFrame` entra 10 px con opacidad durante 240 ms y easing `cubic-bezier(0.22, 1, 0.36, 1)`; el cambio de ruta general es instantáneo para evitar parpadeo.
- `LoginShell` envuelve todos los pasos en `MotionConfig reducedMotion="user"`. `PinStep` y `ConfirmStep` entran y salen con opacidad y un desplazamiento de 12 px durante 350 ms, con easing `cubic-bezier(0.22, 1, 0.36, 1)`; no existe animación editorial ni pulso de `PinDots`. El foco del campo de PIN transiciona borde, sombra y fondo durante 180 ms. Todo queda condicionado a la preferencia de movimiento del usuario.
- `.tappable` responde durante 220 ms y escala a 0.94; el botón compartido usa 0.97 con el muelle existente (`stiffness: 520`, `damping: 30`, `mass: 0.6`). No hay rebote decorativo al hover.
- Las barras de progreso transicionan su ancho durante 500 ms; la meta de escritorio usa 180 ms ease-out y se desactiva con movimiento reducido. La navegación de escritorio cambia color en 200 ms; el dock PWA transiciona color, fondo y respuesta táctil durante 180 ms. La hoja usa el muelle ya implementado.
- En Mi día PWA, `AnimatedNumber` recorre la venta y los KPIs una sola vez; `ShineBorder` tarda 16 s y solo existe en la tarjeta principal. `ClimaIntro` es la única presentación de entrada: no hay revelados escalonados por sección.
- `prefers-reduced-motion` elimina transformaciones, shimmer y animaciones continuas; la información permanece completa. La respuesta háptica complementa, nunca sustituye, el feedback visual.

### Accesibilidad
- Objetivo WCAG AA para cada nuevo uso; medir contraste en ambos temas en vez de asumirlo por el token.
- Foco global visible de 2 px con offset de 2 px; botones y select añaden anillo azul. En el dashboard el foco usa `--desk-accent`, 2 px y offset de 3 px. No suprimir el foco sin reemplazo equivalente.
- Mantener objetivos de al menos 44 px y despeje con `--safe-top`/`--safe-bottom`.
- Todo icono interactivo sin texto conserva nombre accesible; la selección usa `aria-current`, y progreso/estado siempre tienen equivalente textual.
- Comprobar zoom, truncado, lector de pantalla, teclado, movimiento reducido y conectividad intermitente al extender el sistema.

## Do's and Don'ts

### Do:
- **Do** reutilizar los tokens semánticos y primitivos existentes antes de crear valores locales.
- **Do** mantener una sola cifra principal y una sola acción primaria por contexto.
- **Do** preservar juntos los pares claro/oscuro y probar cada estado sin datos, con cero y con meta.
- **Do** trasladar a login y escritorio la jerarquía, el acento funcional y los estados honestos; adaptar la geometría al espacio real.
- **Do** mantener todos los pasos de acceso sobre una sola superficie y conservar Enter/Espacio nativos.
- **Do** reutilizar en Equipo, Horarios, KPIs y Conteos la cifra dominante, las superficies neutras y las métricas con divisores del dashboard.
- **Do** conservar las métricas y accesos aprobados al retirar efectos, y medir cada nuevo par texto/fondo en ambos temas.
- **Do** conservar rutas, permisos, contenido y comportamiento al extender el rediseño.

### Don't:
- **Don't** multiplicar las tarjetas azules ni introducir degradados de texto, meteoros o glow ambiental en la portada operativa y el acceso; la excepción única es el resumen de Mi día PWA.
- **Don't** dar a cada paso del login una tarjeta, radio o lenguaje visual propio.
- **Don't** reintroducir el banner azul del dashboard ni separar sus seis métricas en tarjetas rivales.
- **Don't** añadir ShineBorder, beams, glow o degradados decorativos fuera del resumen de Mi día PWA.
- **Don't** añadir más KPIs, accesos destacados o tarjetas rivales para llenar el primer viewport.
- **Don't** mostrar cero, 0 % o «Descansas» cuando el dato todavía no existe.
- **Don't** aplicar `[data-surface="papel"]` a nuevas superficies sin revisar sus componentes heredados ni ambos temas; hoy se activa solo para `ClarvexApp/` y no es una frontera de seguridad.
- **Don't** añadir librerías, familias tipográficas o tokens paralelos para reproducir lo que el sistema ya resuelve.

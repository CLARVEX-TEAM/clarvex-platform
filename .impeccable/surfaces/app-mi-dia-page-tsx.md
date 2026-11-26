---
version: 1
slug: "app-mi-dia-page-tsx"
primary_target: "app/mi-dia/page.tsx"
related_targets: ["components/my-day/pwa/MiDiaPwa.tsx", "components/my-day/pwa/ResumenDelDiaPwa.tsx"]
---

# Mi día — brief del piloto

Scope: `/mi-dia`, modo Operate. Asesores y gerencia consultan turno, venta y siguientes acciones durante la jornada, con interrupciones frecuentes y desde un teléfono. Se conservan datos, permisos, rutas, contenido y estados; el piloto reorganiza jerarquía y navegación sin añadir funciones comerciales.

## Direction contract

THESIS: Un dashboard operativo convencional con la claridad de Apple Music, las cifras de Revolut y la densidad de Linear. Una sola tarjeta azul protagoniza la jornada; el resto permanece blanco, neutro y estático.

OWN-WORLD: Fondo gris muy claro, tarjetas blancas de 16 px, bordes mínimos y sombras suaves; tarjeta principal azul `#1458bd` con texto blanco, iconos Lucide específicos y efectos heredados de la APK acotados a `ShineBorder`, `AnimatedNumber` y una presentación breve del clima. Sin coreografía por secciones.

STORY: La persona entiende primero su venta y alcance, confirma tickets y prendas, entra a los módulos frecuentes y revisa pendientes. Jornada, tienda, plan y demás contenido existente continúan debajo sin perder funciones.

FIRST VIEWPORT: Perfil y notificaciones arriba; una tarjeta azul de venta o cuenta regresiva con progreso y brillo sutil; dos KPIs con iconos; cuatro accesos rápidos; encabezado y primer elemento de Pendientes; píldora inferior persistente. Los estados antes/durante/cierre/descanso adaptan el contenido sin alterar la composición.

FORM: Estándar de categoría elegido explícitamente por el usuario, con Apple Music, Revolut y Linear como nivel de acabado. Semilla 82fb9e33; ruta code-led y boceto original `.impeccable/mocks/decision/canon.html`. Refinamiento posterior aprobado para trasladar efectos de la APK con movimiento reducido.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.

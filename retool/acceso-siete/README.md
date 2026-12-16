# Siete en Clarvex One

Borrador local para `/p/acceso-clarvex`. El generador trabaja con archivos y nunca se conecta a Retool. La plantilla publicada y la configuración de la organización permanecen intactas.

## Generar y revisar

Desde la raíz, con las dependencias instaladas, ejecutar `pnpm exec tsx retool/acceso-siete/generar.ts`. En `tmp/siete/borrador` aparecen los siguientes archivos.

- `Vista.html` permite revisar ambos temas con el navegador. Simula la estructura de la pantalla con los controles deshabilitados. No pide credenciales ni envía datos.
- `Siete.css` contiene los estilos y los SVG generados desde `lib/marca.ts`. Incluye un logo sin acento como respaldo.
- `FormTitle.html` es el valor dinámico de FormTitle. Calcula el día de Monterrey al abrir el acceso. La clase resultante selecciona la letra y el punto del 7.
- `retool-logo-horizontal.png` (1200 × 300), su SVG y `retool-favicon.ico` (48 × 48) son las propuestas de marca de organización. También están en `public/branding`. Estos archivos estáticos llevan los siete puntos blancos para evitar indicar un día incorrecto.

Con una exportación clásica de esta plantilla en `tmp/siete/original`, ejecutar `pnpm exec tsx retool/acceso-siete/generar.ts tmp/siete/original`. La copia privada en `tmp/siete/plantilla-local` cambia el valor de FormTitle en `src/page1.rsx` y la hoja `lib/$appStyles.css`. No versionar esas exportaciones. Se mantienen las acciones de Retool, Google y el enlace a `/auth/login` para recuperar la contraseña o entrar con enlace.

## Revisión pendiente en Retool

En una copia aislada, comprobar que Retool conserva la clase del título y permite los fondos SVG, que los campos y el enlace de respaldo siguen accesibles, y que el lienzo se ajusta al teclado. La vista local no ejecuta el motor de Retool. No editar la plantilla pública para probar estos cambios.

La configuración de marca revisada aún muestra la C azul en el logo y en el favicon. Los archivos de reemplazo quedan preparados para una autorización posterior. Colores propuestos para la cabecera y la acción principal en la organización, respectivamente, `#1B1035` y `#5B2FC0`.

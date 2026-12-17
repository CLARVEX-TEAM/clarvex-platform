# Clarvex One · La tienda

Propuesta B para el acceso clásico `/p/acceso-clarvex`. La tienda muestra el logotipo de Siete, la ilustración del escaparate y dos opciones. Google conserva su acción de origen. «Continuar con correo» despliega los campos nativos y deja disponible la recuperación por `/auth/login`. La letra de la marca, el punto del 7 y el letrero del escaparate se calculan con la hora de Monterrey.

## Plantilla publicada

El [acceso público](https://captura.adrianluna.mx/p/acceso-clarvex) usa el botón nativo `accesoCorreo` del editor clásico. En la plantilla publicada se conservan los separadores originales y el texto «O» ocultos por CSS. El enlace de recuperación se coloca al final mediante CSS. El título indica si el formulario está abierto. La propiedad `hidden` de los dos campos y el botón de envío usa `{{ !accesoCorreo.value }}`. Retool conserva la condición original del aviso de error y el CSS lo oculta en la bienvenida.

## Noche de tienda · preparación local

El tema se decide en el navegador al abrir el acceso, del 1 de diciembre al 5 de enero en Monterrey. Conserva los campos de correo y la recuperación. En temporada muestra la escena nocturna en ambos modos. La nieve se detiene y se omite con movimiento reducido.

Para la plantilla que ya tiene el botón de correo, el generador cambia únicamente el valor de `FormTitle` y la hoja de estilos. Comparar ambos con la exportación actual antes de aplicar los cambios en Retool. Conservar el respaldo de ambos para poder volver a la versión anterior. El título calcula el día y la temporada con las funciones de `lib/marca.ts` y `lib/navidad.ts`. La previsualización y la hoja resultante incluyen las ilustraciones, sin depender de archivos alojados en Team.

## Generar en local

Desde la raíz, con las dependencias instaladas, ejecutar `pnpm exec tsx retool/acceso-siete/generar.ts`. Los archivos se escriben en `tmp/siete/borrador`.

- `Vista.html` abre y cierra el formulario de correo en el navegador. No recoge datos, no permite iniciar sesión ni necesita red. El tema se adapta a la preferencia del sistema.
- `Siete.css` incluye la ilustración de `tienda.svg` y la marca calculada desde `lib/marca.ts`. El contenedor de marca duplicado se oculta solo en esta pantalla.
- `FormTitle.html` usa el valor del botón desplegable para sustituir la ilustración por el formulario. El título se evalúa al abrir la página.
- El PNG, SVG e ICO de organización se siguen generando sin cambios. No hace falta sustituirlos para esta propuesta.

## Adaptar la exportación de Retool

Con la exportación clásica de Siete en `tmp/siete/base-tienda`, ejecutar `pnpm exec tsx retool/acceso-siete/generar.ts tmp/siete/base-tienda`. También se admite la versión anterior que tenía el título «Inicia sesión» en Markdown. Usar una exportación de origen separada del destino. La copia local en `tmp/siete/plantilla-local` es privada y no se versiona.

Solo si falta el botón de correo en la plantilla original, la transformación modifica tres archivos. En `src/page1.rsx`, sustituye el separador «O» por un [Toggle Button de Retool](https://docs.retool.com/classic-apps/reference/components/toggle-button) llamado `accesoCorreo`, inicialmente desactivado. Los campos, el botón de envío y el aviso de error dependen de su valor. Se conserva la consulta de acceso con sus eventos y validaciones. En `.positions/.page1.positions.json`, el botón ocupa la fila completa y el enlace de recuperación queda al final. La hoja `lib/$appStyles.css` aplica el diseño. La hoja por sí sola no incorpora el botón.

## Comprobación

Ejecutar `pnpm exec tsx --test tests/retool-acceso-siete.test.ts` y revisar `Vista.html` en ambos temas. La vista local reproduce la estructura de los controles sin ejecutar el motor de Retool.

Antes de publicar, comprobar en una copia aislada que el editor reconoce el botón, el título dinámico y los fondos SVG. Revisar el teclado, los mensajes de error, el envío de correo y contraseña, Google, la recuperación y la redirección con una cuenta de prueba. Este generador no publica ni modifica la organización.

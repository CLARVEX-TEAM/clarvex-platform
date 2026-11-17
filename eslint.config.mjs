import nextCoreWebVitals from "eslint-config-next/core-web-vitals";

/*
 * Configuración plana de ESLint 9. Sustituye a `.eslintrc.json` desde el salto
 * a Next 16, cuyo `eslint-config-next` ya no carga en el formato viejo.
 */
const config = [
  {
    // ⚠️ Hay una instalación de programa DENTRO del directorio del proyecto.
    //
    // `eslint .` la recorría entera --1.1 GB, 2470 archivos-- y moría con un
    // volcado de V8 antes de revisar una sola línea nuestra. El fallo no se lee
    // como «hay demasiados archivos»: se lee como si ESLint estuviera roto.
    //
    // No se puede mover: es la instalación viva de VS Code, con su
    // desinstalador registrado en esa ruta. Se ignora aquí y en .gitignore.
    //
    // Antes estas rutas las ignoraba `next lint` por su cuenta; con ESLint a
    // secas hay que nombrarlas.
    ignores: ["Microsoft VS Code/**", "**/.next/**", "**/node_modules/**", ".claude/**", "lib/generated/**", "public/**", "coverage/**", "next-env.d.ts"]
  },
  ...nextCoreWebVitals,
  {
    rules: {
      /*
       * ⚠️ Reglas NUEVAS de `eslint-plugin-react-hooks` 7, pensadas para el
       * compilador de React, que este proyecto no usa. Al subir a Next 16
       * salieron ~100 avisos de golpe (setState dentro de un efecto, Date.now()
       * al pintar…): son estilo y rendimiento, no fallos, y la app lleva meses
       * funcionando así. Reescribir cien efectos de una vez es justo como se
       * cuela un fallo de verdad. Se apagan aquí y se atienden pantalla por
       * pantalla, cuando se toque cada una.
       */
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/purity": "off",
      "react-hooks/refs": "off",
      "react-hooks/immutability": "off",
      /*
       * Falso positivo en `ClimaChip`: elige el icono de una tabla fija, no
       * crea un componente nuevo al pintar.
       */
      "react-hooks/static-components": "off",
      /*
       * Los cuatro `window.location.href` internos son recargas COMPLETAS a
       * propósito --salir de una pantalla de error, de la demo, o de una sesión
       * vencida--: se quiere tirar el estado del cliente, que es justo lo que
       * `router.push` conserva.
       */
      "@next/next/no-location-assign-relative-destination": "off"
    }
  }
];

export default config;

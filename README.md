<p align="center">
  <img src="docs/assets/logo.png" alt="Logotipo de CLARVEX" width="88" height="88">
</p>

<h1 align="center">CLARVEX Team</h1>

<p align="center">
  <strong>Ventas, equipo y operación retail en un mismo lugar.</strong><br>
  Una plataforma para acompañar la jornada del equipo y dar a gerencia una visión clara de la tienda.
</p>

<p align="center">
  <a href="https://github.com/CLARVEX-TEAM/clarvex-platform/actions/workflows/ci.yml">
    <img src="https://github.com/CLARVEX-TEAM/clarvex-platform/actions/workflows/ci.yml/badge.svg?branch=main" alt="Estado de CI en main">
  </a>
  <img src="https://img.shields.io/badge/Next.js-16.4-171717?logo=nextdotjs&amp;logoColor=white" alt="Next.js 16.4">
  <img src="https://img.shields.io/badge/React-19.3-149ECA?logo=react&amp;logoColor=white" alt="React 19.3">
  <img src="https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&amp;logoColor=white" alt="TypeScript en modo estricto">
  <img src="https://img.shields.io/badge/licencia-propietaria-294EB9" alt="Licencia propietaria">
</p>

<p align="center">
  <a href="https://team.clarvex.tech">Abrir CLARVEX</a> ·
  <a href="#funcionalidades">Funcionalidades</a> ·
  <a href="#arquitectura">Arquitectura</a> ·
  <a href="#desarrollo-local">Desarrollo local</a> ·
  <a href="#documentación">Documentación</a>
</p>

## El producto

CLARVEX Team reúne información comercial, coordinación del equipo y seguimiento de tareas para tiendas retail. Los asesores consultan sus resultados y actividades durante la jornada. Gerencia supervisa el desempeño de la tienda, organiza la operación y da seguimiento a los asuntos que requieren atención.

La plataforma ofrece tres experiencias conectadas a la misma API y base de datos.

| Experiencia | Uso principal |
| --- | --- |
| **PWA** | Acceso desde el navegador o mediante instalación en el teléfono, con navegación móvil y temas claro y oscuro. |
| **Aplicación Android** | Portada «Mi día», integración con el dispositivo, cámara, escaneo y notificaciones nativas. El contenedor se mantiene en un repositorio independiente. |
| **Escritorio de gerencia** | Centro de control de ventas y operación, tendencias, desempeño del equipo y panel de ventas en vivo. |

Las capacidades disponibles dependen del puesto, la tienda, la configuración y el dispositivo. La aplicación Android incorpora una cola para operaciones compatibles con trabajo sin conexión.

## Funcionalidades

| Área | Capacidades |
| --- | --- |
| **Ventas y metas** | KPIs diarios, desglose por día y colaborador, avance a meta, tendencias e indicadores comerciales. |
| **Comisiones** | Cálculo por rol y esquema configurado, con periodos de calendario retail. |
| **Equipo y jornada** | Horarios, asistencia, solicitudes de corrección, días y cambios, uniformes y gestión de dispositivos. |
| **Operación** | Plan del día, pendientes con responsables y fechas, bitácora, checklist de apertura y cierre, y evidencias. |
| **Inventario** | Conteos, marbetes, faltantes y herramientas de kardex. |
| **Comunicación** | Comunicados con confirmación de lectura, chat, notificaciones y reconocimientos. |
| **Capacitación** | Contenidos formativos, evaluaciones y seguimiento de cursos y certificados. |
| **Campañas** | Captura de donativos, metas, avances y reconocimientos por campaña. |
| **WhatsApp** | Avisos operativos, consultas, recepción de evidencias y moderación de grupos configurados. |
| **Administración y soporte** | Gestión de tiendas, usuarios y suscripciones, además de seguimiento de solicitudes de soporte. |

### Acceso por responsabilidad

| Perfil | Alcance |
| --- | --- |
| **Asesor** | Información personal de ventas, metas, comisiones, horarios y trabajo asignado. |
| **Gerente y subgerente** | Indicadores de tienda, seguimiento del equipo y herramientas de coordinación y captura. |
| **Regional** | Consulta y seguimiento de las tiendas autorizadas. |
| **Administrador de plataforma** | Administración de tiendas, usuarios y facturación según sus permisos. |

Las comprobaciones de acceso se realizan en el servidor y consideran la tienda y la identidad de la sesión.

## Arquitectura

```mermaid
flowchart LR
  PWA["PWA"] --> APP["CLARVEX · Next.js"]
  ANDROID["Aplicación Android"] --> APP
  DESK["Escritorio de gerencia"] --> APP
  RETOOL["Captura en Retool"] --> API["API autorizada"]
  API --> APP
  APP --> DB[("PostgreSQL")]
  APP --> R2["Archivos privados · Cloudflare R2"]
  APP <--> WA["WhatsApp · Evolution API y n8n"]
  APP --> OTEL["OpenTelemetry y Grafana Faro"]
```

La captura operativa se realiza desde Retool mediante endpoints autorizados de CLARVEX. Las vistas de la plataforma consultan los datos persistidos para presentar resultados, horarios y seguimiento del trabajo. Las integraciones externas se habilitan mediante configuración por servicio y tienda.

El modelo de datos conserva dos criterios centrales.

- El calendario retail define los periodos de ventas y metas.
- `Schedule.status` determina la condición laboral de una persona para una fecha. Las metas y las ventas se consultan desde los registros de KPIs.

### Stack tecnológico

| Capa | Tecnología |
| --- | --- |
| Aplicación | Next.js 16.4.6, App Router y React 19.3 |
| Lenguaje | TypeScript con comprobación estricta |
| Interfaz | Tailwind CSS 4.3, Base UI y componentes propios |
| Visualización y movimiento | Recharts y Motion (`framer-motion`) |
| Persistencia | PostgreSQL 16, Prisma 7.10 y adaptador `pg` |
| Autenticación | JWT con `jose`, PIN y WebAuthn |
| Archivos | Cloudflare R2 mediante API compatible con S3 |
| Observabilidad | OpenTelemetry en servidor y Grafana Faro en navegador |
| Ejecución | Node.js 24 según `.nvmrc` y pnpm 10.12.1 |
| Producción | AWS EC2 y PM2, con despliegues por versión |

Las versiones de referencia se mantienen en [`package.json`](package.json), [`pnpm-lock.yaml`](pnpm-lock.yaml) y [`.nvmrc`](.nvmrc).

## Desarrollo local

El acceso al código y su uso están sujetos a autorización del titular y a las condiciones de [`LICENSE`](LICENSE).

### Requisitos

- Node.js en la versión indicada por `.nvmrc`.
- pnpm 10.12.1, disponible mediante Corepack.
- Una base PostgreSQL local dedicada al desarrollo.
- Configuración de los servicios que se necesiten probar.

### Instalación

```bash
git clone https://github.com/CLARVEX-TEAM/clarvex-platform.git
cd clarvex-platform
corepack pnpm install --frozen-lockfile
```

Copiar `.env.example` a `.env` y adaptar la configuración al entorno local. Para el arranque básico, definir `DATABASE_URL` y `AUTH_SECRET`. La plantilla incluye referencias para almacenamiento, notificaciones e integraciones opcionales.

```env
DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/clarvex_dev?schema=public"
AUTH_SECRET="reemplazar-por-un-secreto-aleatorio-de-al-menos-32-caracteres"
```

Generar el cliente de Prisma y aplicar las migraciones a la base local configurada.

```bash
corepack pnpm exec prisma generate
corepack pnpm exec prisma migrate deploy
corepack pnpm dev --webpack
```

La aplicación queda disponible en `http://localhost:3000`. El arranque de desarrollo utiliza Webpack, en línea con la configuración de compilación del repositorio. El alta inicial de tiendas y usuarios depende de la configuración del entorno.

### Compilación de producción

Configurar también `WEBAUTHN_RP_ID` y `WEBAUTHN_ORIGIN` para el dominio correspondiente antes de compilar y ejecutar en producción.

```bash
corepack pnpm build
corepack pnpm start
```

## Calidad y pruebas

La validación combina análisis estático, pruebas unitarias, integración con PostgreSQL efímero, verificaciones de seguridad y pruebas de navegador.

| Comando | Validación |
| --- | --- |
| `corepack pnpm exec tsc --noEmit --incremental false` | Tipos de TypeScript. |
| `corepack pnpm lint` | ESLint con cero advertencias permitidas. |
| `corepack pnpm test` | Suite unitaria. |
| `corepack pnpm test:security-protection` | Guardas de protección del entorno de pruebas. |
| `corepack pnpm test:integration` | Integración y aislamiento entre tiendas. |
| `corepack pnpm test:visual` | Renderizado, tokens y comportamiento de pantallas públicas en Playwright. |
| `corepack pnpm build` | Compilación de producción. |

Las suites que cargan Prisma requieren `TEST_DATABASE_URL`. La integración requiere además `ALLOW_INTEGRATION_TEST_DATABASE=true`, `NODE_ENV=test` y una base local desechable con registros sintéticos. El comando `test:integration` establece las dos últimas variables de ejecución. La preparación del entorno se documenta en la [guía de pruebas](docs/testing/SAFE_TEST_ENVIRONMENT.md) y en el [workflow de CI](.github/workflows/ci.yml).

Las pruebas de navegador utilizan Chromium. Las verificaciones públicas actuales cubren `/login` y `/mantenimiento` en claro y oscuro. Para los scripts de despliegue y restauración existen simulaciones independientes en [`tests/deploy-release.sim.sh`](tests/deploy-release.sim.sh) y [`tests/restaurar-aislado.sim.sh`](tests/restaurar-aislado.sim.sh).

El estado vigente de las comprobaciones puede consultarse en [GitHub Actions](https://github.com/CLARVEX-TEAM/clarvex-platform/actions/workflows/ci.yml).

## Seguridad y datos

- Sesiones mediante cookies `HttpOnly` y `Secure` en producción, con revocación por versión de sesión.
- Autorización por rol, tienda y recurso en los endpoints.
- Limitación de solicitudes y controles para operaciones sensibles.
- Archivos en almacenamiento privado y acceso mediante proxy autenticado o enlaces firmados.
- Configuración de secretos mediante variables de entorno y credenciales con alcance por servicio.
- Identidad de dispositivos Android mediante llaves registradas y validación de solicitudes firmadas.
- Cabeceras de seguridad, incluida una política de contenido configurada para los servicios utilizados.

La vinculación de un dispositivo acredita la posesión de su llave registrada. La procedencia de una APK depende de los controles de atestación o aprobación del dispositivo que estén disponibles.

## Operación y despliegue

La publicación se realiza mediante un proceso manual autorizado. El [workflow de despliegue](.github/workflows/deploy.yml) incorpora comprobaciones del commit y de CI. El script [`deploy-release.sh`](scripts/deploy-release.sh) prepara una release independiente, comprueba los procesos de PM2 y verifica la salud antes de completar la activación.

Cada release conserva sus artefactos de compilación. El procedimiento contempla la recuperación de la versión anterior ante un fallo de activación. Las migraciones se gestionan por separado y su reversión requiere un plan específico.

| Recurso | Función |
| --- | --- |
| `GET /api/health` | Comprobación pública del estado de la aplicación y la base de datos. |
| `GET /api/health?deep=1` | Comprobación adicional de R2 con autorización del cron. |
| [`scripts/backup-db.ts`](scripts/backup-db.ts) | Respaldo de PostgreSQL a R2 y, según configuración, S3, con política de retención. |
| [`scripts/restaurar-aislado.sh`](scripts/restaurar-aislado.sh) | Verificación de un respaldo en un contenedor PostgreSQL temporal y aislado. |
| [`scripts/vigilar-crons.ts`](scripts/vigilar-crons.ts) | Seguimiento de ejecuciones programadas. |

## Estructura del repositorio

```text
app/                    Rutas, pantallas y endpoints de Next.js
components/             Interfaz compartida, PWA, APK y escritorio
lib/                    Lógica de dominio, autorización e integraciones
prisma/                 Esquema y migraciones
public/                 Identidad visual y archivos públicos
scripts/                Despliegue, respaldos y operación
tests/                  Pruebas unitarias, integración y navegador
docs/                   Documentación técnica y recursos
```

## Documentación

| Documento | Contenido |
| --- | --- |
| [`AGENTS.md`](AGENTS.md) | Instrucciones de trabajo y decisiones del proyecto. |
| [`CLAUDE.md`](CLAUDE.md) | Contexto técnico y antecedentes operativos. |
| [`GUIA-AGENTE.md`](GUIA-AGENTE.md) | Guía de trabajo para el agente de desarrollo. |
| [`.env.example`](.env.example) | Referencia inicial de configuración. |
| [`prisma/schema.prisma`](prisma/schema.prisma) | Modelo de datos de la plataforma. |
| [`.github/workflows/`](.github/workflows/) | Validaciones y automatización del repositorio. |
| [`LICENSE`](LICENSE) | Titularidad y condiciones de uso del software. |

## Propiedad y contacto

**Copyright © 2026 Adrian Luna. Todos los derechos reservados.**

El software, su documentación y su identidad visual se rigen por las condiciones de [`LICENSE`](LICENSE). El uso, la reproducción, la modificación y la distribución requieren autorización del titular.

Contacto del proyecto a través del [perfil de CLARVEX Team en GitHub](https://github.com/CLARVEX-TEAM).

import { NextResponse } from "next/server";
import { isApiError, requireSession } from "@/lib/api";
import { PORTAL_BENEFITHUB, armarCatalogo, puedeVerBeneficios, type Beneficio } from "@/lib/beneficios";
import datos from "@/lib/beneficios-datos.json";
import { resolveMonterreyDate } from "@/lib/cron-time";

export const dynamic = "force-dynamic";

/**
 * El catálogo de BenefitHub para la persona que lo pide.
 *
 * ⚠️ **Los códigos de cupón salen SOLO de aquí.** Importar el JSON desde la
 * pantalla los metería en un chunk de JavaScript que se descarga sin sesión.
 * Son de BenefitHub para la gente de Axo, no para cualquiera que abra la web.
 */
export async function GET() {
  const session = await requireSession();
  if (isApiError(session)) return session;
  if (!puedeVerBeneficios(session)) {
    return NextResponse.json({ error: "Los beneficios de BenefitHub son para el equipo de Axo." }, { status: 403 });
  }
  const hoy = resolveMonterreyDate().dateKey;
  return NextResponse.json(
    { hoy, portal: PORTAL_BENEFITHUB, ...armarCatalogo(datos as Beneficio[], hoy) },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}

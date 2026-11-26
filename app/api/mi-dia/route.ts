import { isApiError, requireSession } from "@/lib/api";
import { respuestaMiDia } from "@/lib/my-day-data";

export const dynamic = "force-dynamic";

/** Jornada de la PWA instalada. La APK usa `/api/app/native/my-day`. */
export async function GET() {
  const session = await requireSession();
  if (isApiError(session)) return session;
  return respuestaMiDia(session, {
    installationId: "pwa",
    profile: "PERSONAL",
    appVersion: "PWA"
  }, false);
}

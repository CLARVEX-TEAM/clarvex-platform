import { isApiError, requireSession } from "@/lib/api";
import { respuestaMiDia } from "@/lib/my-day-data";
import { isNativeDeviceError, requireNativeDevice } from "@/lib/native-device-auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await requireSession();
  if (isApiError(session)) return session;
  const device = await requireNativeDevice(request, session);
  if (isNativeDeviceError(device)) return device;
  return respuestaMiDia(session, device, true);
}

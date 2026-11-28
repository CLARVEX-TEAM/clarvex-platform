import { prisma } from "@/lib/prisma";
import { laborProfileData } from "@/lib/labor-profile-data";
import type { LaborProfileInput } from "@/lib/labor-profile-data";

export { laborProfileData } from "@/lib/labor-profile-data";
export type { LaborProfileInput, LaborProfileUpdateData } from "@/lib/labor-profile-data";

export async function laborProfileDataWithCurrent(targetUserId: string, input: LaborProfileInput) {
  const current = input.vacationDays === undefined ? null : await prisma.user.findUnique({
    where: { id: targetUserId },
    select: { vacationDays: true }
  });
  return laborProfileData(input, current?.vacationDays);
}

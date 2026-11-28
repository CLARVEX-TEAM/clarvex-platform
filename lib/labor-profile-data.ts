export type LaborProfileInput = {
  birthDate?: string | null | undefined;
  hireDate?: string | null | undefined;
  hoursOwed?: number | undefined;
  vacationDays?: number | undefined;
  paidDays?: number | undefined;
};

export type LaborProfileUpdateData = {
  birthDate?: Date | null;
  hireDate?: Date | null;
  hoursOwed?: number;
  vacationDays?: number;
  vacationBaselineAt?: Date;
  paidDays?: number;
};

function toDate(value: string | null | undefined): Date | null | undefined {
  if (value === undefined) return undefined;
  return value === null ? null : new Date(`${value}T00:00:00.000Z`);
}

export function laborProfileData(
  input: LaborProfileInput,
  currentVacationDays: number | undefined,
  now = new Date()
): LaborProfileUpdateData {
  const data: LaborProfileUpdateData = {};
  const birthDate = toDate(input.birthDate);
  const hireDate = toDate(input.hireDate);
  if (birthDate !== undefined) data.birthDate = birthDate;
  if (hireDate !== undefined) data.hireDate = hireDate;
  if (input.hoursOwed !== undefined) data.hoursOwed = input.hoursOwed;
  if (input.paidDays !== undefined) data.paidDays = input.paidDays;
  if (input.vacationDays !== undefined) {
    data.vacationDays = input.vacationDays;
    if (currentVacationDays !== input.vacationDays) data.vacationBaselineAt = now;
  }
  return data;
}

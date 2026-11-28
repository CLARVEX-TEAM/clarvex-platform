import { startOfWeek } from "@/lib/schedule-week";

export function teamAchievement(dailySales: number | null, dailyGoal: number | null): number | null {
  if (dailySales === null || dailyGoal === null || dailyGoal === 0) return null;
  return Math.round((dailySales / dailyGoal) * 10_000) / 100;
}

export function teamWeekStart(today: string): Date {
  return startOfWeek(new Date(`${today}T00:00:00.000Z`));
}

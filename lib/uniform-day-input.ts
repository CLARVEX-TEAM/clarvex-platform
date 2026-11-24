import { z } from "zod";

export const uniformDayInput = z.object({
  weekday: z.number().int().min(0).max(6),
  womanTop: z.string().trim().min(1).max(80),
  womanBottom: z.string().trim().min(1).max(80),
  manTop: z.string().trim().min(1).max(80),
  manBottom: z.string().trim().min(1).max(80),
  note: z.string().trim().max(200).nullable().optional()
});

export const uniformCapture = z.object({
  storeId: z.string().trim().min(1).max(64),
  actor: z.string().trim().min(1).max(200),
  days: z.array(uniformDayInput.extend({ version: z.iso.datetime().nullable() })).min(1).max(7)
    .refine(days => new Set(days.map(day => day.weekday)).size === days.length, "Un día aparece más de una vez.")
});

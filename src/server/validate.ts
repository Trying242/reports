import { z } from "zod";

const name = z.string().trim().min(1).max(80);
const notes = z.string().trim().max(500);

export const profileInput = z.object({
  firstName: name,
  lastName: name,
});

export const hoursInput = z.object({
  hours: z.string().trim().regex(/^\d{1,3}(\.\d{1,2})?$/),
  year: z.coerce.number().int().min(2000).max(2100),
  month: z.coerce.number().int().min(1).max(12),
  notes,
});

export const groupInput = z.object({
  name: name,
  description: z.string().trim().max(280),
});

export const settingsInput = z.object({
  orgName: name,
  deadlineDay: z.coerce.number().int().min(1).max(28),
  reminderDay: z.coerce.number().int().min(1).max(28),
  timezone: z.string().trim().min(1).max(80),
});

export const correctionInput = z.object({
  note: z.string().trim().min(3).max(500),
});

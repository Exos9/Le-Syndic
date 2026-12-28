import { z } from "zod";
import { THEMES } from "./players";

const day = z.iso.date();
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .default(null)
    .transform((text) => text || null);

const repeat = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("WEEKDAYS"), weekdays: z.array(z.int().min(1).max(7)).min(1).max(7) }),
  z.object({ kind: z.literal("AFTER_DAYS"), everyDays: z.int().min(1).max(365) }),
]);

export const taskDetails = z.object({
  title: z.string().trim().min(1).max(120),
  notes: optionalText(2000),
  topic: optionalText(60),
  dueOn: day.nullable().default(null),
  needsHome: z.boolean().default(true),
  cantWait: z.boolean().default(false),
  repeat: repeat.nullable().default(null),
});

export const newTask = taskDetails.extend({
  scope: z.enum(["PERSON", "FLOOR", "HOUSE"]),
  ownerId: z.uuid().optional(),
});

export const requestKey = z.object({ requestKey: z.uuid() });
export const priceChoice = z.object({ effort: z.enum(["TINY", "MEDIUM", "BIG"]), dreaded: z.boolean() });
export const agreement = z.object({ offerId: z.uuid() });
export const position = z.object({ position: z.int().min(-100_000).max(100_000).nullable() });

export const gridChange = z.object({
  effort: z.enum(["TINY", "MEDIUM", "BIG", "DREADED"]),
  points: z.int().min(1).max(100),
});

export const profileChange = z.object({
  name: z.string().trim().min(1).max(40).optional(),
  theme: z.enum(THEMES).optional(),
  away: z
    .discriminatedUnion("on", [
      z.object({ on: z.literal(false) }),
      z.object({ on: z.literal(true), until: day.nullable() }),
    ])
    .optional(),
});

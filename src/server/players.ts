import type { Ctx } from "./db";
import { AppError } from "./errors";
import type { Actor } from "./tasks/lock";
import { fromDbDate, houseDay, toDbDate, type Day } from "./time/house-day";

export const THEMES = ["system", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

export function themeOf(preferences: unknown): Theme {
  const theme = (preferences as { theme?: unknown } | null)?.theme;
  return THEMES.find((t) => t === theme) ?? "system";
}

export interface ProfileChange {
  name?: string;
  theme?: Theme;
  away?: { on: false } | { on: true; until: Day | null };
}

export async function updateProfile(ctx: Ctx, actor: Actor, change: ProfileChange): Promise<void> {
  if (change.away?.on && change.away.until !== null) {
    // Coming back today or earlier would switch Away off at once.
    if (change.away.until <= houseDay(ctx.now, actor.household)) throw new AppError("bad_request");
  }
  await ctx.db.player.update({
    where: { id: actor.id },
    data: {
      name: change.name,
      preferences: change.theme ? { ...(actor.preferences as object), theme: change.theme } : undefined,
      ...(change.away && {
        away: change.away.on,
        awayUntil: change.away.on && change.away.until ? toDbDate(change.away.until) : null,
      }),
    },
  });
}

/** Switches Away off at 04:00 on the return date. */
export async function endFinishedTrips(ctx: Ctx): Promise<number> {
  const away = await ctx.db.player.findMany({
    where: { away: true, awayUntil: { not: null } },
    include: { household: true },
  });
  let ended = 0;
  for (const player of away) {
    if (fromDbDate(player.awayUntil!) > houseDay(ctx.now, player.household)) continue;
    const done = await ctx.db.player.updateMany({
      where: { id: player.id, away: true, awayUntil: player.awayUntil },
      data: { away: false, awayUntil: null },
    });
    ended += done.count;
  }
  return ended;
}

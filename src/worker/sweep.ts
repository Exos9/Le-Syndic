import type { Ctx } from "@/server/db";
import { endFinishedTrips } from "@/server/players";
import { settleOverduePrices } from "@/server/pricing/pricing";
import { openDueCopies } from "@/server/repeats/repeats";

/**
 * Does whatever is due. Each step reads what is waiting from the database, so
 * running it twice changes nothing and a late run catches up.
 */
export async function sweep(ctx: Ctx) {
  // Prices first, so a repeat opened in the same run already has its price.
  const priced = await settleOverduePrices(ctx);
  const opened = await openDueCopies(ctx);
  const returned = await endFinishedTrips(ctx);
  await ctx.db.session.deleteMany({ where: { expiresAt: { lte: ctx.now } } });
  return { priced, opened, returned };
}

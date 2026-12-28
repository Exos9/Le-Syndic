import type { Effort } from "@/generated/prisma/client";
import { transact, type Ctx } from "../db";
import { AppError } from "../errors";
import type { Actor } from "../tasks/lock";

export const STARTER_GRID: Record<Effort, number> = { TINY: 2, MEDIUM: 5, BIG: 10, DREADED: 5 };

/** Suggests new points for one effort. Nothing changes until someone else agrees. */
export function proposeGridChange(ctx: Ctx, actor: Actor, effort: Effort, newPoints: number): Promise<void> {
  return transact(ctx.db, async (tx) => {
    // The rule row is the lock for everything about this effort.
    await tx.$queryRaw`SELECT 1 FROM "GridRule" WHERE "householdId" = ${actor.householdId}::uuid AND "effort" = ${effort}::"Effort" FOR UPDATE`;
    const rule = await tx.gridRule.findUniqueOrThrow({
      where: { householdId_effort: { householdId: actor.householdId, effort } },
    });
    if (rule.points === newPoints) throw new AppError("bad_request");
    await tx.gridChange.updateMany({
      where: { householdId: actor.householdId, effort, status: "PENDING" },
      data: { status: "SUPERSEDED" },
    });
    await tx.gridChange.create({
      data: {
        householdId: actor.householdId,
        effort,
        oldPoints: rule.points,
        newPoints,
        proposerId: actor.id,
        createdAt: ctx.now,
      },
    });
  });
}

/** Applies to prices chosen from now on. Agreed prices stay as they are. */
export function agreeGridChange(ctx: Ctx, actor: Actor, changeId: string): Promise<void> {
  return transact(ctx.db, async (tx) => {
    const change = await tx.gridChange.findFirst({ where: { id: changeId, householdId: actor.householdId } });
    if (!change) throw new AppError("not_found");
    if (change.proposerId === actor.id) throw new AppError("own_offer");
    const applied = await tx.gridChange.updateMany({
      where: { id: changeId, status: "PENDING" },
      data: { status: "APPLIED", agreedById: actor.id, appliedAt: ctx.now },
    });
    if (applied.count === 0) throw new AppError("offer_changed");
    await tx.gridRule.update({
      where: { householdId_effort: { householdId: actor.householdId, effort: change.effort } },
      data: { points: change.newPoints },
    });
  });
}

/** Either side can drop a suggestion. */
export async function withdrawGridChange(ctx: Ctx, actor: Actor, changeId: string): Promise<void> {
  const dropped = await ctx.db.gridChange.updateMany({
    where: { id: changeId, householdId: actor.householdId, status: "PENDING" },
    data: { status: "WITHDRAWN" },
  });
  if (dropped.count === 0) throw new AppError("offer_changed");
}

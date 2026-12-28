import type { Effort, PriceSource, Task } from "@/generated/prisma/client";
import { transact, type Ctx, type Tx } from "../db";
import { AppError } from "../errors";
import { earn } from "../ledger/ledger";
import { canPrice } from "../permissions/permissions";
import { lockTask, relock, type Actor } from "../tasks/lock";
import { fallbackCutoff, undoDeadline } from "../time/house-day";

export const FALLBACK_POINTS = 5;

export interface PriceChoice {
  effort: Exclude<Effort, "DREADED">;
  dreaded: boolean;
}

async function pointsFor(tx: Tx, householdId: string, choice: PriceChoice): Promise<number> {
  const rules = await tx.gridRule.findMany({ where: { householdId } });
  const points = (effort: Effort) => rules.find((r) => r.effort === effort)!.points;
  return points(choice.effort) + (choice.dreaded ? points("DREADED") : 0);
}

/** Pays the person who finished the task, if someone has and it has a price. */
export async function payIfDue(tx: Tx, task: Task, now: Date): Promise<number | null> {
  if (task.agreedPoints === null) return null;
  const completion = await tx.taskCompletion.findFirst({ where: { taskId: task.id, undoneAt: null } });
  if (!completion) return null;
  await earn(tx, {
    playerId: completion.playerId,
    points: task.agreedPoints,
    reason: task.title,
    completionId: completion.id,
    now,
  });
  return task.agreedPoints;
}

/** Fixes the price. The task must be locked and unpriced. */
async function settle(tx: Tx, task: Task, points: number, source: PriceSource, pricedById: string | null, now: Date) {
  const price = { agreedPoints: points, priceSource: source, pricedById, pricedAt: now };
  const priced = await tx.task.update({ where: { id: task.id }, data: price });
  await payIfDue(tx, priced, now);

  if (task.seriesId) {
    await tx.taskSeries.update({ where: { id: task.seriesId }, data: { agreedPoints: points } });
    // The next copy may already be open and waiting for the same price.
    const siblings = await tx.task.findMany({
      where: { seriesId: task.seriesId, id: { not: task.id }, agreedPoints: null, status: { not: "ARCHIVED" } },
      select: { id: true },
      orderBy: { id: "asc" },
    });
    for (const { id } of siblings) {
      const sibling = await relock(tx, id);
      if (sibling.agreedPoints !== null) continue;
      await tx.priceProposal.updateMany({ where: { taskId: id, status: "PENDING" }, data: { status: "EXPIRED" } });
      await payIfDue(tx, await tx.task.update({ where: { id }, data: price }), now);
    }
  }
}

async function lockForPricing(tx: Tx, actor: Actor, taskId: string): Promise<Task> {
  const task = await lockTask(tx, actor, taskId);
  if (task.status === "ARCHIVED") throw new AppError("not_open");
  if (!canPrice(actor, task)) throw new AppError("own_task_price");
  if (task.agreedPoints !== null) throw new AppError("already_priced");
  return task;
}

/**
 * On someone's personal task this sets the price, and the first price stands.
 * On a shared task it makes an offer, or counters the one on the table.
 */
export function offerPrice(ctx: Ctx, actor: Actor, taskId: string, choice: PriceChoice): Promise<"priced" | "offered"> {
  return transact(ctx.db, async (tx) => {
    const task = await lockForPricing(tx, actor, taskId);
    const points = await pointsFor(tx, task.householdId, choice);

    if (task.scope === "PERSON") {
      await settle(tx, task, points, "PERSON", actor.id, ctx.now);
      return "priced";
    }

    const pending = await tx.priceProposal.findFirst({ where: { taskId, status: "PENDING" } });
    const isCounter = pending !== null && pending.proposerId !== actor.id;
    if (pending && isCounter && pending.points === points) {
      await tx.priceProposal.update({ where: { id: pending.id }, data: { status: "ACCEPTED" } });
      await settle(tx, task, points, "AGREEMENT", actor.id, ctx.now);
      return "priced";
    }
    if (pending) {
      await tx.priceProposal.update({
        where: { id: pending.id },
        data: { status: isCounter ? "COUNTERED" : "WITHDRAWN" },
      });
    }
    await tx.priceProposal.create({ data: { taskId, proposerId: actor.id, points, createdAt: ctx.now } });
    if (isCounter) await tx.task.update({ where: { id: taskId }, data: { priceClockAt: ctx.now } });
    return "offered";
  });
}

export function agreePrice(ctx: Ctx, actor: Actor, taskId: string, proposalId: string): Promise<void> {
  return transact(ctx.db, async (tx) => {
    const task = await lockForPricing(tx, actor, taskId);
    const proposal = await tx.priceProposal.findFirst({ where: { id: proposalId, taskId, status: "PENDING" } });
    if (!proposal) throw new AppError("offer_changed");
    if (proposal.proposerId === actor.id) throw new AppError("own_offer");
    await tx.priceProposal.update({ where: { id: proposal.id }, data: { status: "ACCEPTED" } });
    await settle(tx, task, proposal.points, "AGREEMENT", actor.id, ctx.now);
  });
}

/**
 * Takes back this person's own last pricing step: an offer still on the table,
 * or a price they set or agreed in the last 10 minutes that has not been paid.
 */
export function undoPrice(ctx: Ctx, actor: Actor, taskId: string): Promise<void> {
  return transact(ctx.db, async (tx) => {
    const task = await lockTask(tx, actor, taskId);

    if (task.agreedPoints === null) {
      const mine = await tx.priceProposal.findFirst({
        where: { taskId, proposerId: actor.id, status: "PENDING" },
      });
      if (!mine) throw new AppError("offer_changed");
      await tx.priceProposal.update({ where: { id: mine.id }, data: { status: "WITHDRAWN" } });
      // Put back the offer this one countered.
      const before = await tx.priceProposal.findFirst({
        where: { taskId, status: "COUNTERED" },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      });
      if (before) await tx.priceProposal.update({ where: { id: before.id }, data: { status: "PENDING" } });
      return;
    }

    if (task.pricedById !== actor.id || !task.pricedAt) throw new AppError("not_allowed");
    if (ctx.now > undoDeadline(task.pricedAt)) throw new AppError("undo_expired");

    const copies = task.seriesId
      ? await tx.task.findMany({
          where: { seriesId: task.seriesId, pricedById: actor.id, pricedAt: task.pricedAt },
          select: { id: true },
        })
      : [{ id: task.id }];
    const ids = copies.map((c) => c.id);
    const paid = await tx.pointEntry.count({
      where: { completion: { taskId: { in: ids }, undoneAt: null }, kind: "EARN" },
    });
    if (paid > 0) throw new AppError("already_paid");

    await tx.task.updateMany({ where: { id: { in: ids } }, data: { ...UNPRICED, priceClockAt: ctx.now } });
    if (task.seriesId) await tx.taskSeries.update({ where: { id: task.seriesId }, data: { agreedPoints: null } });
    if (task.priceSource === "AGREEMENT") {
      const accepted = await tx.priceProposal.findFirst({
        where: { taskId, status: "ACCEPTED" },
        orderBy: { createdAt: "desc" },
      });
      if (accepted && accepted.proposerId !== actor.id) {
        await tx.priceProposal.update({ where: { id: accepted.id }, data: { status: "PENDING" } });
      }
    }
  });
}

const UNPRICED = { agreedPoints: null, priceSource: null, pricedById: null, pricedAt: null } as const;

/** Repeating tasks keep their price until someone who can see them reopens it. */
export function reopenPrice(ctx: Ctx, actor: Actor, taskId: string): Promise<void> {
  return transact(ctx.db, async (tx) => {
    const task = await lockTask(tx, actor, taskId);
    if (task.status !== "OPEN") throw new AppError("not_open");
    if (!task.seriesId) throw new AppError("not_allowed");
    await tx.task.update({ where: { id: taskId }, data: { ...UNPRICED, priceClockAt: ctx.now } });
    await tx.taskSeries.update({ where: { id: task.seriesId }, data: { agreedPoints: null } });
  });
}

/** After 24 hours a personal task takes 5, a shared one its last offer or 5. */
export async function settleOverduePrices(ctx: Ctx): Promise<number> {
  const cutoff = fallbackCutoff(ctx.now);
  const due = await ctx.db.task.findMany({
    where: { agreedPoints: null, status: { in: ["OPEN", "DONE"] }, priceClockAt: { lte: cutoff } },
    select: { id: true },
    orderBy: { id: "asc" },
  });
  let settled = 0;
  for (const { id } of due) {
    await transact(ctx.db, async (tx) => {
      const task = await relock(tx, id);
      // Someone may have priced or countered it since the list was read.
      if (task.agreedPoints !== null || task.status === "ARCHIVED" || task.priceClockAt > cutoff) return;
      const offer = await tx.priceProposal.findFirst({ where: { taskId: id, status: "PENDING" } });
      if (offer) await tx.priceProposal.update({ where: { id: offer.id }, data: { status: "ACCEPTED" } });
      await settle(tx, task, offer?.points ?? FALLBACK_POINTS, "FALLBACK", null, ctx.now);
      settled++;
    });
  }
  return settled;
}

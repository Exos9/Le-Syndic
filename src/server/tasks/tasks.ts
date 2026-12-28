import type { TaskScope } from "@/generated/prisma/client";
import { transact, type Ctx, type Tx } from "../db";
import { AppError } from "../errors";
import { canEdit, canFinish } from "../permissions/permissions";
import { firstOn, nextOpening, ruleData, ruleOf, type RepeatRule } from "../repeats/repeats";
import { payIfDue } from "../pricing/pricing";
import { reverseEarn } from "../ledger/ledger";
import { fromDbDate, houseDay, toDbDate, undoDeadline, type Day } from "../time/house-day";
import { lockTask, type Actor } from "./lock";

export interface TaskDetails {
  title: string;
  notes: string | null;
  topic: string | null;
  dueOn: Day | null;
  needsHome: boolean;
  cantWait: boolean;
  repeat: RepeatRule | null;
}

export interface NewTask extends TaskDetails {
  scope: TaskScope;
  /** For a personal task. Defaults to the person adding it. */
  ownerId?: string;
}

function firstDue(repeat: RepeatRule | null, dueOn: Day | null, today: Day): Day | null {
  return repeat?.kind === "WEEKDAYS" ? firstOn(repeat.weekdays, dueOn ?? today) : dueOn;
}

export function createTask(ctx: Ctx, actor: Actor, input: NewTask): Promise<string> {
  return transact(ctx.db, async (tx) => {
    let ownerId: string | null = null;
    if (input.scope === "PERSON") {
      ownerId = input.ownerId ?? actor.id;
      const owner = await tx.player.findFirst({
        where: { id: ownerId, householdId: actor.householdId, status: "ACTIVE" },
      });
      if (!owner) throw new AppError("not_found");
    }
    if (input.scope === "FLOOR") {
      const neighbours = await tx.player.count({ where: { floorId: actor.floorId, status: "ACTIVE" } });
      if (neighbours < 2) throw new AppError("not_allowed");
    }
    const dueOn = firstDue(input.repeat, input.dueOn, houseDay(ctx.now, actor.household));
    const series = input.repeat ? await tx.taskSeries.create({ data: ruleData(input.repeat) }) : null;
    const task = await tx.task.create({
      data: {
        householdId: actor.householdId,
        title: input.title,
        notes: input.notes,
        topic: input.topic,
        scope: input.scope,
        ownerId,
        floorId: input.scope === "FLOOR" ? actor.floorId : null,
        dueOn: dueOn ? toDbDate(dueOn) : null,
        needsHome: input.needsHome,
        cantWait: input.cantWait,
        seriesId: series?.id ?? null,
        createdById: actor.id,
        createdAt: ctx.now,
        priceClockAt: ctx.now,
      },
    });
    return task.id;
  });
}

export function editTask(ctx: Ctx, actor: Actor, taskId: string, input: TaskDetails): Promise<void> {
  return transact(ctx.db, async (tx) => {
    const task = await lockTask(tx, actor, taskId);
    if (!canEdit(actor, task)) throw new AppError("not_allowed");
    if (task.status !== "OPEN") throw new AppError("not_open");

    let seriesId = task.seriesId;
    if (seriesId && !input.repeat) {
      await tx.taskSeries.update({ where: { id: seriesId }, data: { active: false } });
      seriesId = null;
    } else if (seriesId && input.repeat) {
      await tx.taskSeries.update({ where: { id: seriesId }, data: ruleData(input.repeat) });
    } else if (input.repeat) {
      const series = await tx.taskSeries.create({
        data: { ...ruleData(input.repeat), agreedPoints: task.agreedPoints },
      });
      seriesId = series.id;
    }
    const dueOn = firstDue(input.repeat, input.dueOn, houseDay(ctx.now, actor.household));
    await tx.task.update({
      where: { id: taskId },
      data: {
        title: input.title,
        notes: input.notes,
        topic: input.topic,
        needsHome: input.needsHome,
        cantWait: input.cantWait,
        dueOn: dueOn ? toDbDate(dueOn) : null,
        seriesId,
      },
    });
  });
}

/** Removing a repeating task also stops the repeat. */
export function archiveTask(ctx: Ctx, actor: Actor, taskId: string): Promise<void> {
  return transact(ctx.db, async (tx) => {
    const task = await lockTask(tx, actor, taskId);
    if (!canEdit(actor, task)) throw new AppError("not_allowed");
    if (task.status === "ARCHIVED") return;
    if (task.status !== "OPEN") throw new AppError("not_open");
    await tx.task.update({ where: { id: taskId }, data: { status: "ARCHIVED", archivedAt: ctx.now } });
    if (task.seriesId) await tx.taskSeries.update({ where: { id: task.seriesId }, data: { active: false } });
  });
}

export function restoreTask(ctx: Ctx, actor: Actor, taskId: string): Promise<void> {
  return transact(ctx.db, async (tx) => {
    const task = await lockTask(tx, actor, taskId);
    if (!canEdit(actor, task)) throw new AppError("not_allowed");
    if (task.status === "OPEN") return;
    if (task.status !== "ARCHIVED" || !task.archivedAt) throw new AppError("not_open");
    if (ctx.now > undoDeadline(task.archivedAt)) throw new AppError("undo_expired");
    await tx.task.update({ where: { id: taskId }, data: { status: "OPEN", archivedAt: null } });
    if (task.seriesId) await tx.taskSeries.update({ where: { id: task.seriesId }, data: { active: true } });
  });
}

export interface FinishResult {
  /** Null while the task waits for a price. */
  points: number | null;
}

/**
 * Finishes a task once. The task row is locked, so of several simultaneous
 * requests the first one is recorded and paid. The same person asking again
 * gets the same answer; anyone else is told it is already done.
 */
export function finishTask(ctx: Ctx, actor: Actor, taskId: string, requestKey: string): Promise<FinishResult> {
  return transact(ctx.db, async (tx) => {
    const task = await lockTask(tx, actor, taskId);
    if (!canFinish(actor, task)) throw new AppError("not_allowed");

    const current = await tx.taskCompletion.findFirst({ where: { taskId, undoneAt: null } });
    if (current?.playerId === actor.id) return { points: task.agreedPoints };
    if (current) throw new AppError("already_done");
    if (task.status !== "OPEN") throw new AppError("not_open");

    const sameTap = await tx.taskCompletion.findUnique({
      where: { playerId_requestKey: { playerId: actor.id, requestKey } },
    });
    // A late retry of a tap that has since been undone must not finish it again.
    if (sameTap) throw new AppError("not_open");

    const today = houseDay(ctx.now, actor.household);
    await tx.taskCompletion.create({
      data: { taskId, playerId: actor.id, finishedAt: ctx.now, houseDay: toDbDate(today), requestKey },
    });
    await tx.task.update({ where: { id: taskId }, data: { status: "DONE" } });
    await scheduleNext(tx, task.seriesId, today, task.dueOn ? fromDbDate(task.dueOn) : null);
    return { points: await payIfDue(tx, task, ctx.now) };
  });
}

async function scheduleNext(tx: Tx, seriesId: string | null, finishedOn: Day, dueOn: Day | null) {
  if (!seriesId) return;
  await tx.$queryRaw`SELECT 1 FROM "TaskSeries" WHERE "id" = ${seriesId}::uuid FOR UPDATE`;
  const series = await tx.taskSeries.findUniqueOrThrow({ where: { id: seriesId } });
  if (!series.active) return;
  const nextOn = nextOpening(ruleOf(series), finishedOn, dueOn);
  await tx.taskSeries.update({ where: { id: seriesId }, data: { nextOn: toDbDate(nextOn) } });
}

/** Reopens a task its finisher marked done in the last 10 minutes. */
export function undoFinish(ctx: Ctx, actor: Actor, taskId: string): Promise<void> {
  return transact(ctx.db, async (tx) => {
    const task = await lockTask(tx, actor, taskId);
    const completion = await tx.taskCompletion.findFirst({
      where: { taskId, undoneAt: null },
      include: { entries: { where: { kind: "EARN" } } },
    });
    if (!completion) {
      if (task.status === "OPEN") return;
      throw new AppError("not_open");
    }
    if (completion.playerId !== actor.id) throw new AppError("not_allowed");
    if (ctx.now > undoDeadline(completion.finishedAt)) throw new AppError("undo_expired");

    if (task.seriesId) {
      await tx.$queryRaw`SELECT 1 FROM "TaskSeries" WHERE "id" = ${task.seriesId}::uuid FOR UPDATE`;
      // At 04:00 the next copy may have opened already. Only one can be open.
      const later = await tx.task.findMany({
        where: { seriesId: task.seriesId, createdAt: { gt: task.createdAt }, status: { not: "ARCHIVED" } },
      });
      if (later.some((t) => t.status === "DONE")) throw new AppError("next_copy_done");
      await tx.task.updateMany({
        where: { id: { in: later.map((t) => t.id) } },
        data: { status: "ARCHIVED", archivedAt: ctx.now },
      });
      await tx.taskSeries.update({ where: { id: task.seriesId }, data: { nextOn: null } });
    }

    const paid = completion.entries[0];
    if (paid) await reverseEarn(tx, paid, ctx.now);
    await tx.taskCompletion.update({ where: { id: completion.id }, data: { undoneAt: ctx.now } });
    await tx.task.update({ where: { id: taskId }, data: { status: "OPEN" } });
  });
}

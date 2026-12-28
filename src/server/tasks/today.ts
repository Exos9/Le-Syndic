import type { Player, Task } from "@/generated/prisma/client";
import { transact, type Ctx } from "../db";
import { AppError } from "../errors";
import { canFinish } from "../permissions/permissions";
import { fromDbDate, houseDay, toDbDate, type Day } from "../time/house-day";
import { lockTask, type Actor } from "./lock";

export function isAway(player: Pick<Player, "away" | "awayUntil">, today: Day): boolean {
  return player.away && (player.awayUntil === null || fromDbDate(player.awayUntil) > today);
}

type Orderable = Pick<
  Task,
  "id" | "householdId" | "scope" | "ownerId" | "floorId" | "createdById" | "status" | "needsHome" | "cantWait" | "dueOn" | "createdAt"
>;

/**
 * What this person could do today, best first. Can't-wait tasks lead, then due
 * by today, then undated, then due later, oldest first in each group. "Do
 * first" and "Not this one" win over all of that until 04:00.
 */
export function todayTasks<T extends Orderable>(actor: Actor, tasks: T[], positions: Map<string, number>, today: Day): T[] {
  const away = isAway(actor, today);
  const group = (t: T) => {
    if (t.cantWait) return 0;
    if (!t.dueOn) return 2;
    return fromDbDate(t.dueOn) <= today ? 1 : 3;
  };
  return tasks
    .filter((t) => t.status === "OPEN" && canFinish(actor, t) && !(away && t.needsHome))
    .sort(
      (a, b) =>
        (positions.get(a.id) ?? 0) - (positions.get(b.id) ?? 0) ||
        group(a) - group(b) ||
        a.createdAt.getTime() - b.createdAt.getTime() ||
        a.id.localeCompare(b.id),
    );
}

/** Returns where the task stood before, so the move can be undone. */
export function moveInToday(ctx: Ctx, actor: Actor, taskId: string, to: "front" | "back"): Promise<number | null> {
  return transact(ctx.db, async (tx) => {
    const task = await lockTask(tx, actor, taskId);
    if (!canFinish(actor, task)) throw new AppError("not_allowed");
    await tx.$queryRaw`SELECT 1 FROM "Player" WHERE "id" = ${actor.id}::uuid FOR UPDATE`;
    const day = toDbDate(houseDay(ctx.now, actor.household));
    const ends = await tx.todayOrder.aggregate({
      where: { playerId: actor.id, houseDay: day },
      _min: { position: true },
      _max: { position: true },
    });
    const before = await tx.todayOrder.findUnique({ where: { playerId_taskId: { playerId: actor.id, taskId } } });
    const position =
      to === "front" ? Math.min(ends._min.position ?? 0, 0) - 1 : Math.max(ends._max.position ?? 0, 0) + 1;
    await tx.todayOrder.upsert({
      where: { playerId_taskId: { playerId: actor.id, taskId } },
      create: { playerId: actor.id, taskId, position, houseDay: day },
      update: { position, houseDay: day },
    });
    return before && before.houseDay.getTime() === day.getTime() ? before.position : null;
  });
}

/** Undoes a move by putting back the position moveInToday() returned. */
export function placeInToday(ctx: Ctx, actor: Actor, taskId: string, position: number | null): Promise<void> {
  return transact(ctx.db, async (tx) => {
    const task = await lockTask(tx, actor, taskId);
    if (!canFinish(actor, task)) throw new AppError("not_allowed");
    await tx.todayOrder.deleteMany({ where: { playerId: actor.id, taskId } });
    if (position !== null) {
      const houseDayNow = toDbDate(houseDay(ctx.now, actor.household));
      await tx.todayOrder.create({ data: { playerId: actor.id, taskId, position, houseDay: houseDayNow } });
    }
  });
}

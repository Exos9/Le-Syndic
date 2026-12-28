import type { TaskSeries } from "@/generated/prisma/client";
import { transact, type Ctx } from "../db";
import { addDays, fromDbDate, houseDay, toDbDate, weekday, type Day } from "../time/house-day";

export type RepeatRule = { kind: "WEEKDAYS"; weekdays: number[] } | { kind: "AFTER_DAYS"; everyDays: number };

export function ruleOf(series: Pick<TaskSeries, "kind" | "weekdays" | "everyDays">): RepeatRule {
  return series.kind === "WEEKDAYS"
    ? { kind: "WEEKDAYS", weekdays: series.weekdays }
    : { kind: "AFTER_DAYS", everyDays: series.everyDays! };
}

export function ruleData(rule: RepeatRule) {
  return rule.kind === "WEEKDAYS"
    ? { kind: rule.kind, weekdays: [...new Set(rule.weekdays)].sort(), everyDays: null }
    : { kind: rule.kind, weekdays: [], everyDays: rule.everyDays };
}

/** The first chosen weekday on or after a day. */
export function firstOn(weekdays: number[], from: Day): Day {
  for (let i = 0; i < 7; i++) {
    const day = addDays(from, i);
    if (weekdays.includes(weekday(day))) return day;
  }
  throw new Error("a weekday rule needs at least one day");
}

/**
 * When the next copy opens. Done early, a Monday task skips to the Monday
 * after; done late, missed days are dropped rather than piled up.
 */
export function nextOpening(rule: RepeatRule, finishedOn: Day, dueOn: Day | null): Day {
  if (rule.kind === "AFTER_DAYS") return addDays(finishedOn, rule.everyDays);
  const last = dueOn !== null && dueOn > finishedOn ? dueOn : finishedOn;
  return firstOn(rule.weekdays, addDays(last, 1));
}

/** Opens every copy whose day has come. */
export async function openDueCopies(ctx: Ctx): Promise<number> {
  const waiting = await ctx.db.taskSeries.findMany({
    where: { active: true, nextOn: { not: null }, tasks: { none: { status: "OPEN" } } },
    select: { id: true, tasks: { take: 1, select: { household: true } } },
  });
  let opened = 0;
  for (const { id, tasks } of waiting) {
    const household = tasks[0]!.household;
    const today = houseDay(ctx.now, household);
    await transact(ctx.db, async (tx) => {
      // Claiming nextOn makes a second run find nothing to do.
      await tx.$queryRaw`SELECT 1 FROM "TaskSeries" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const series = await tx.taskSeries.findUniqueOrThrow({ where: { id } });
      if (!series.active || !series.nextOn || fromDbDate(series.nextOn) > today) return;
      const last = await tx.task.findFirstOrThrow({
        where: { seriesId: id },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      });
      await tx.taskSeries.update({ where: { id }, data: { nextOn: null } });
      await tx.task.create({
        data: {
          householdId: last.householdId,
          title: last.title,
          notes: last.notes,
          topic: last.topic,
          scope: last.scope,
          ownerId: last.ownerId,
          floorId: last.floorId,
          needsHome: last.needsHome,
          cantWait: last.cantWait,
          createdById: last.createdById,
          seriesId: id,
          dueOn: toDbDate(fromDbDate(series.nextOn)),
          agreedPoints: series.agreedPoints,
          priceSource: series.agreedPoints === null ? null : "SERIES",
          pricedAt: series.agreedPoints === null ? null : ctx.now,
          priceClockAt: ctx.now,
          createdAt: ctx.now,
        },
      });
      opened++;
    });
  }
  return opened;
}

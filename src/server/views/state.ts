// The only code that shapes what the API sends. Everything here starts from
// visibleTasks(), so a floor's tasks never leave that floor.
import type { Effort, PriceSource, TaskScope } from "@/generated/prisma/client";
import type { Ctx } from "../db";
import { canEdit, canFinish, canPrice, visibleTasks } from "../permissions/permissions";
import { themeOf, type Theme } from "../players";
import { ruleOf, type RepeatRule } from "../repeats/repeats";
import type { Actor } from "../tasks/lock";
import { isAway, todayTasks } from "../tasks/today";
import { fromDbDate, houseDay, toDbDate, undoDeadline, type Day } from "../time/house-day";

export interface TaskView {
  id: string;
  title: string;
  notes: string | null;
  topic: string | null;
  scope: TaskScope;
  ownerId: string | null;
  done: boolean;
  dueOn: Day | null;
  needsHome: boolean;
  cantWait: boolean;
  repeat: RepeatRule | null;
  points: number | null;
  priceSource: PriceSource | null;
  offer: { id: string; points: number; byId: string } | null;
  finished: { byId: string; undoUntil: string | null } | null;
  can: { finish: boolean; price: boolean; edit: boolean; reopenPrice: boolean };
  /** This person's own last price can be taken back until then. */
  undoPriceUntil: string | null;
}

export interface ResidentView {
  id: string;
  name: string;
  balance: number;
  lifetime: number;
  doneToday: number;
  away: boolean;
  awayUntil: Day | null;
}

export interface GridChangeView {
  id: string;
  effort: Effort;
  oldPoints: number;
  newPoints: number;
  byId: string;
}

export interface AppState {
  me: { id: string; floorId: string; theme: Theme; canUseFloorScope: boolean };
  day: Day;
  floors: { id: string; name: string; residents: ResidentView[] }[];
  tasks: TaskView[];
  /** Task IDs in order. The first is the main one. */
  today: string[];
  /** Task IDs waiting for a price from this person. */
  toPrice: string[];
  grid: Record<Effort, number>;
  gridOffers: GridChangeView[];
  gridNews: GridChangeView[];
}

export async function buildState(ctx: Ctx, actor: Actor): Promise<AppState> {
  const { db, now } = ctx;
  const { householdId } = actor;
  const day = houseDay(now, actor.household);
  const recently = new Date(now.getTime() - (undoDeadline(now).getTime() - now.getTime()));

  const [floors, tasks, order, sums, doneToday, rules, changes] = await Promise.all([
    db.floor.findMany({
      where: { householdId },
      orderBy: { position: "asc" },
      include: { players: { where: { status: "ACTIVE" }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] } },
    }),
    db.task.findMany({
      where: {
        AND: [
          visibleTasks(actor),
          {
            OR: [
              { status: "OPEN" },
              { status: "DONE", agreedPoints: null },
              {
                status: "DONE",
                completions: {
                  some: { undoneAt: null, OR: [{ houseDay: toDbDate(day) }, { finishedAt: { gte: recently } }] },
                },
              },
            ],
          },
        ],
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      include: {
        series: true,
        proposals: { where: { status: "PENDING" } },
        completions: { where: { undoneAt: null } },
      },
    }),
    db.todayOrder.findMany({ where: { playerId: actor.id, houseDay: toDbDate(day) } }),
    db.pointEntry.groupBy({ by: ["playerId", "kind"], where: { player: { householdId } }, _sum: { amount: true } }),
    db.taskCompletion.groupBy({
      by: ["playerId"],
      where: { player: { householdId }, houseDay: toDbDate(day), undoneAt: null },
      _count: true,
    }),
    db.gridRule.findMany({ where: { householdId } }),
    db.gridChange.findMany({
      where: { householdId, OR: [{ status: "PENDING" }, { status: "APPLIED", appliedAt: { not: null } }] },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
  ]);

  const total = (playerId: string, earnedOnly: boolean) =>
    sums
      .filter((s) => s.playerId === playerId && (!earnedOnly || s.kind === "EARN" || s.kind === "EARN_REVERSAL"))
      .reduce((sum, s) => sum + (s._sum.amount ?? 0), 0);

  const views = tasks.map((task): TaskView => {
    const offer = task.proposals[0];
    const completion = task.completions[0];
    const undoUntil = completion && undoDeadline(completion.finishedAt);
    const priceUndo = task.pricedAt && undoDeadline(task.pricedAt);
    const open = task.status === "OPEN";
    return {
      id: task.id,
      title: task.title,
      notes: task.notes,
      topic: task.topic,
      scope: task.scope,
      ownerId: task.ownerId,
      done: !open,
      dueOn: task.dueOn && fromDbDate(task.dueOn),
      needsHome: task.needsHome,
      cantWait: task.cantWait,
      repeat: task.series && ruleOf(task.series),
      points: task.agreedPoints,
      priceSource: task.priceSource,
      offer: offer ? { id: offer.id, points: offer.points, byId: offer.proposerId } : null,
      finished: completion
        ? {
            byId: completion.playerId,
            undoUntil: completion.playerId === actor.id && undoUntil! >= now ? undoUntil!.toISOString() : null,
          }
        : null,
      can: {
        finish: open && canFinish(actor, task),
        price: task.agreedPoints === null && canPrice(actor, task),
        edit: open && canEdit(actor, task),
        reopenPrice: open && task.seriesId !== null && task.agreedPoints !== null,
      },
      undoPriceUntil:
        open && task.pricedById === actor.id && priceUndo && priceUndo >= now ? priceUndo.toISOString() : null,
    };
  });

  const positions = new Map(order.map((o) => [o.taskId, o.position]));
  const change = (c: (typeof changes)[number]): GridChangeView => ({
    id: c.id,
    effort: c.effort,
    oldPoints: c.oldPoints,
    newPoints: c.newPoints,
    byId: c.proposerId,
  });

  return {
    me: {
      id: actor.id,
      floorId: actor.floorId,
      theme: themeOf(actor.preferences),
      canUseFloorScope: (floors.find((f) => f.id === actor.floorId)?.players.length ?? 0) > 1,
    },
    day,
    floors: floors.map((floor) => ({
      id: floor.id,
      name: floor.name,
      residents: floor.players.map((p) => ({
        id: p.id,
        name: p.name,
        balance: total(p.id, false),
        lifetime: total(p.id, true),
        doneToday: doneToday.find((d) => d.playerId === p.id)?._count ?? 0,
        away: isAway(p, day),
        awayUntil: isAway(p, day) && p.awayUntil ? fromDbDate(p.awayUntil) : null,
      })),
    })),
    tasks: views,
    today: todayTasks(actor, tasks, positions, day).map((t) => t.id),
    toPrice: views.filter((t) => t.can.price && t.offer?.byId !== actor.id).map((t) => t.id),
    grid: Object.fromEntries(rules.map((r) => [r.effort, r.points])) as Record<Effort, number>,
    gridOffers: changes.filter((c) => c.status === "PENDING").map(change),
    gridNews: changes
      .filter((c) => c.status === "APPLIED" && houseDay(c.appliedAt!, actor.household) === day)
      .map(change),
  };
}

export interface HistoryEntry {
  id: string;
  amount: number;
  kind: "EARN" | "EARN_REVERSAL" | "SPEND" | "REFUND";
  reason: string;
  day: Day;
}

/** A person's own points history. Nobody else's reasons are ever sent. */
export async function buildHistory(ctx: Ctx, actor: Actor): Promise<HistoryEntry[]> {
  const entries = await ctx.db.pointEntry.findMany({
    where: { playerId: actor.id },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 200,
  });
  return entries.map((e) => ({
    id: e.id,
    amount: e.amount,
    kind: e.kind,
    reason: e.reason,
    day: houseDay(e.createdAt, actor.household),
  }));
}

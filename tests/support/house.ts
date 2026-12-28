import { randomUUID } from "node:crypto";
import { inject } from "vitest";
import { createDb, type Ctx, type Db } from "@/server/db";
import { addResident, createHousehold } from "@/server/households";
import { createTask, finishTask, type NewTask } from "@/server/tasks/tasks";
import { offerPrice, type PriceChoice } from "@/server/pricing/pricing";
import type { Actor } from "@/server/tasks/lock";

let shared: Db | undefined;
export const testDb = () => (shared ??= createDb(inject("appUrl")));

export const TINY: PriceChoice = { effort: "TINY", dreaded: false };
export const MEDIUM: PriceChoice = { effort: "MEDIUM", dreaded: false };
export const BIG: PriceChoice = { effort: "BIG", dreaded: false };

export const NOON = new Date("2027-01-12T11:00:00Z"); // a Tuesday, 12:00 in Paris

/** Four residents: Ana and Bea upstairs, Cleo and Dev downstairs. */
export async function fourResidents(db = testDb()) {
  const house = await createHousehold(db, "Test house", ["Upstairs", "Downstairs"]);
  const [up, down] = [house.floors[0]!, house.floors[1]!];
  const add = (name: string, floorId: string, founder: boolean): Promise<Actor> =>
    addResident(db, { householdId: house.id, floorId, name, founder, oidcSubject: `${name}-${randomUUID()}` });
  const ana = await add("Ana", up.id, true);
  const bea = await add("Bea", up.id, false);
  const cleo = await add("Cleo", down.id, true);
  const dev = await add("Dev", down.id, false);
  return { db, house, ana, bea, cleo, dev, everyone: [ana, bea, cleo, dev] };
}

export const at = (now: Date | string, db = testDb()): Ctx => ({ db, now: new Date(now) });
export const minutesAfter = (date: Date, minutes: number) => new Date(date.getTime() + minutes * 60_000);

export function newTask(ctx: Ctx, actor: Actor, input: Partial<NewTask> = {}) {
  return createTask(ctx, actor, {
    title: "Task",
    notes: null,
    topic: null,
    dueOn: null,
    needsHome: true,
    cantWait: false,
    repeat: null,
    scope: "PERSON",
    ...input,
  });
}

/** Gives a person points the ordinary way: a task, a price, a finish. */
export async function earnPoints(ctx: Ctx, actor: Actor, pricer: Actor, choice = BIG) {
  const id = await newTask(ctx, actor);
  await offerPrice(ctx, pricer, id, choice);
  await finishTask(ctx, actor, id, randomUUID());
  return id;
}

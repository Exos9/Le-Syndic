import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { agreePrice, offerPrice, reopenPrice, undoPrice } from "@/server/pricing/pricing";
import type { Actor } from "@/server/tasks/lock";
import { archiveTask, editTask, finishTask, restoreTask, undoFinish } from "@/server/tasks/tasks";
import { moveInToday, placeInToday } from "@/server/tasks/today";
import { buildState } from "@/server/views/state";
import { at, fourResidents, MEDIUM, newTask, NOON } from "../support/house";

const now = at(NOON);
const outcome = (work: Promise<unknown>) => work.then(() => "ok", (e) => e.code ?? e);
const details = { title: "Edited", notes: null, topic: null, dueOn: null, needsHome: true, cantWait: false, repeat: null };

/** Every kind of task, and what each of the four may do with it. */
const CASES = [
  {
    task: "Ana's personal task, added by Cleo",
    make: (h: House) => newTask(now, h.cleo, { ownerId: h.ana.id }),
    sees: ["Ana", "Bea", "Cleo", "Dev"],
    finishes: ["Ana"],
    prices: ["Bea", "Cleo", "Dev"],
    edits: ["Ana", "Cleo"],
  },
  {
    task: "an Upstairs task",
    make: (h: House) => newTask(now, h.ana, { scope: "FLOOR" }),
    sees: ["Ana", "Bea"],
    finishes: ["Ana", "Bea"],
    prices: ["Ana", "Bea"],
    edits: ["Ana", "Bea"],
  },
  {
    task: "a Downstairs task",
    make: (h: House) => newTask(now, h.dev, { scope: "FLOOR" }),
    sees: ["Cleo", "Dev"],
    finishes: ["Cleo", "Dev"],
    prices: ["Cleo", "Dev"],
    edits: ["Cleo", "Dev"],
  },
  {
    task: "a house task",
    make: (h: House) => newTask(now, h.bea, { scope: "HOUSE" }),
    sees: ["Ana", "Bea", "Cleo", "Dev"],
    finishes: ["Ana", "Bea", "Cleo", "Dev"],
    prices: ["Ana", "Bea", "Cleo", "Dev"],
    edits: ["Ana", "Bea", "Cleo", "Dev"],
  },
];
type House = Awaited<ReturnType<typeof fourResidents>>;

describe.each(CASES)("$task", ({ make, sees, finishes, prices, edits }) => {
  const refusal = (actor: Actor, code: string) => (sees.includes(actor.name) ? code : "not_found");

  it.each(["Ana", "Bea", "Cleo", "Dev"])("gives %s exactly the right access", async (name) => {
    const house = await fourResidents();
    const actor = house.everyone.find((p) => p.name === name)!;
    const id = await make(house);

    const state = await buildState(now, actor);
    expect(state.tasks.some((t) => t.id === id)).toBe(sees.includes(name));
    expect(state.today.includes(id)).toBe(finishes.includes(name));
    expect(state.toPrice.includes(id)).toBe(prices.includes(name));

    const view = state.tasks.find((t) => t.id === id);
    if (view) {
      expect(view.can).toEqual({
        finish: finishes.includes(name),
        price: prices.includes(name),
        edit: edits.includes(name),
        reopenPrice: false,
      });
    }

    expect(await outcome(moveInToday(now, actor, id, "back"))).toBe(finishes.includes(name) ? "ok" : refusal(actor, "not_allowed"));
    expect(await outcome(placeInToday(now, actor, id, null))).toBe(finishes.includes(name) ? "ok" : refusal(actor, "not_allowed"));
    expect(await outcome(offerPrice(now, actor, id, MEDIUM))).toBe(prices.includes(name) ? "ok" : refusal(actor, "own_task_price"));
    expect(await outcome(editTask(now, actor, id, details))).toBe(edits.includes(name) ? "ok" : refusal(actor, "not_allowed"));
    expect(await outcome(archiveTask(now, actor, id))).toBe(edits.includes(name) ? "ok" : refusal(actor, "not_allowed"));
    expect(await outcome(restoreTask(now, actor, id))).toBe(edits.includes(name) ? "ok" : refusal(actor, "not_allowed"));
    expect(await outcome(finishTask(now, actor, id, randomUUID()))).toBe(finishes.includes(name) ? "ok" : refusal(actor, "not_allowed"));

    if (!sees.includes(name)) {
      expect(await outcome(undoFinish(now, actor, id))).toBe("not_found");
      expect(await outcome(undoPrice(now, actor, id))).toBe("not_found");
      expect(await outcome(reopenPrice(now, actor, id))).toBe("not_found");
      expect(await outcome(agreePrice(now, actor, id, randomUUID()))).toBe("not_found");
    }
  });
});

it("keeps two houses apart", async () => {
  const [here, there] = [await fourResidents(), await fourResidents()];
  const id = await newTask(now, here.ana, { scope: "HOUSE" });
  expect((await buildState(now, there.ana)).tasks).toEqual([]);
  expect(await outcome(finishTask(now, there.ana, id, randomUUID()))).toBe("not_found");
  expect(await outcome(newTask(now, there.ana, { ownerId: here.ana.id }))).toBe("not_found");
});

it("refuses a floor task on a floor with one resident", async () => {
  const { db, ana, bea } = await fourResidents();
  await db.player.update({ where: { id: bea.id }, data: { status: "ARCHIVED" } });
  expect(await outcome(newTask(now, ana, { scope: "FLOOR" }))).toBe("not_allowed");
  expect((await buildState(now, ana)).me.canUseFloorScope).toBe(false);
});

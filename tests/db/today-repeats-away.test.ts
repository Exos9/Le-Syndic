import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { updateProfile } from "@/server/players";
import { openDueCopies } from "@/server/repeats/repeats";
import type { Actor } from "@/server/tasks/lock";
import { archiveTask, editTask, finishTask, undoFinish } from "@/server/tasks/tasks";
import { moveInToday, placeInToday } from "@/server/tasks/today";
import { buildState } from "@/server/views/state";
import { sweep } from "@/worker/sweep";
import { at, fourResidents, newTask, NOON, testDb } from "../support/house";

const now = at(NOON);
const db = testDb();
const openTitles = async (ctx: typeof now, actor: Actor) => {
  const state = await buildState(ctx, actor);
  return state.today.map((id) => state.tasks.find((t) => t.id === id)!.title);
};
const reload = (actor: Actor) => db.player.findUniqueOrThrow({ where: { id: actor.id }, include: { household: true } });

describe("Today", () => {
  it("puts can't-wait first, then due, then undated, then later", async () => {
    const { ana } = await fourResidents();
    await newTask(now, ana, { title: "later", dueOn: "2027-01-20" });
    await newTask(now, ana, { title: "undated" });
    await newTask(now, ana, { title: "due", dueOn: "2027-01-12" });
    await newTask(now, ana, { title: "missed", dueOn: "2027-01-02" });
    await newTask(now, ana, { title: "dog", cantWait: true });
    expect(await openTitles(now, ana)).toEqual(["dog", "due", "missed", "undated", "later"]);
  });

  it("moves tasks for this person only, until 04:00, and can undo it", async () => {
    const { ana, bea } = await fourResidents();
    const [a, , c] = [
      await newTask(now, ana, { title: "a", scope: "HOUSE" }),
      await newTask(now, ana, { title: "b", scope: "HOUSE" }),
      await newTask(now, ana, { title: "c", scope: "HOUSE" }),
    ];
    const before = await moveInToday(now, ana, a, "back");
    expect(await openTitles(now, ana)).toEqual(["b", "c", "a"]);
    await moveInToday(now, ana, c, "front");
    expect(await openTitles(now, ana)).toEqual(["c", "b", "a"]);
    await placeInToday(now, ana, a, before);
    expect(await openTitles(now, ana)).toEqual(["c", "a", "b"]);
    expect(await openTitles(now, bea)).toEqual(["a", "b", "c"]);
    expect(await openTitles(at("2027-01-13T04:00:00+01:00"), ana)).toEqual(["a", "b", "c"]);
  });

  it("counts finished tasks until 04:00", async () => {
    const { ana } = await fourResidents();
    const id = await newTask(now, ana);
    await finishTask(now, ana, id, randomUUID());
    const count = async (time: string) =>
      (await buildState(at(time), ana)).floors[0]!.residents.find((r) => r.id === ana.id)!.doneToday;
    expect(await count("2027-01-13T03:59:00+01:00")).toBe(1);
    expect(await count("2027-01-13T04:00:00+01:00")).toBe(0);
  });
});

describe("repeats", () => {
  it.each([
    ["spring", "2027-03-27T12:00:00+01:00", "2027-03-28T03:59:59+02:00", "2027-03-28T04:00:00+02:00"],
    ["autumn", "2027-10-30T12:00:00+02:00", "2027-10-31T03:59:59+01:00", "2027-10-31T04:00:00+01:00"],
  ])("open at 04:00 on the %s clock change", async (_, done, early, opens) => {
    const { ana } = await fourResidents();
    const id = await newTask(at(done), ana, { title: "bins", repeat: { kind: "AFTER_DAYS", everyDays: 1 } });
    await finishTask(at(done), ana, id, randomUUID());
    await openDueCopies(at(early));
    expect(await openTitles(at(early), ana)).toEqual([]);
    await openDueCopies(at(opens));
    expect(await openTitles(at(opens), ana)).toEqual(["bins"]);
  });

  it("have one open copy, however late and however often the worker runs", async () => {
    const { ana } = await fourResidents();
    const id = await newTask(now, ana, { repeat: { kind: "WEEKDAYS", weekdays: [1, 2, 3, 4, 5, 6, 7] } });
    await finishTask(now, ana, id, randomUUID());
    const muchLater = at("2027-02-20T12:00:00+01:00");
    await Promise.all([sweep(muchLater), sweep(muchLater), sweep(muchLater)]);
    await sweep(muchLater);
    expect(await openTitles(muchLater, ana)).toHaveLength(1);
  });

  it("take back the next copy when the finish is undone just after 04:00", async () => {
    const { ana } = await fourResidents();
    const id = await newTask(now, ana, { title: "bins", repeat: { kind: "AFTER_DAYS", everyDays: 1 } });
    await finishTask(at("2027-01-13T03:55:00+01:00"), ana, id, randomUUID());
    const after = at("2027-01-13T04:01:00+01:00");
    await openDueCopies(after);
    await undoFinish(after, ana, id);
    await openDueCopies(after);
    expect(await openTitles(after, ana)).toEqual(["bins"]);
  });

  it("stop when the task is removed or the repeat is switched off", async () => {
    const { ana } = await fourResidents();
    const repeat = { kind: "AFTER_DAYS", everyDays: 1 } as const;
    const removed = await newTask(now, ana, { repeat });
    await archiveTask(now, ana, removed);
    const edited = await newTask(now, ana, { repeat });
    await editTask(now, ana, edited, {
      title: "once", notes: null, topic: null, dueOn: null, needsHome: true, cantWait: false, repeat: null,
    });
    await finishTask(now, ana, edited, randomUUID());
    const later = at("2027-01-20T12:00:00+01:00");
    await openDueCopies(later);
    expect(await openTitles(later, ana)).toEqual([]);
  });
});

describe("Away mode", () => {
  it("hides needs-home tasks from Today, leaves them for others and in Lists", async () => {
    const { ana, bea } = await fourResidents();
    const bins = await newTask(now, ana, { title: "bins", scope: "HOUSE" });
    await newTask(now, ana, { title: "call", needsHome: false });
    await updateProfile(now, ana, { away: { on: true, until: null } });
    const away = await reload(ana);
    expect(await openTitles(now, away)).toEqual(["call"]);
    expect((await buildState(now, away)).tasks.map((t) => t.id)).toContain(bins);
    expect(await openTitles(now, bea)).toEqual(["bins"]);
  });

  it("ends at 04:00 on the return date, with or without the worker", async () => {
    const { ana } = await fourResidents();
    await newTask(now, ana, { title: "bins" });
    await updateProfile(now, ana, { away: { on: true, until: "2027-01-15" } });
    const away = await reload(ana);
    expect(await openTitles(at("2027-01-15T03:59:00+01:00"), away)).toEqual([]);
    expect(await openTitles(at("2027-01-15T04:00:00+01:00"), away)).toEqual(["bins"]);
    await sweep(at("2027-01-15T03:59:00+01:00"));
    expect((await reload(ana)).away).toBe(true);
    await sweep(at("2027-01-15T04:00:00+01:00"));
    expect(await reload(ana)).toMatchObject({ away: false, awayUntil: null });
  });

  it("refuses a return date that has already come", async () => {
    const { ana } = await fourResidents();
    await expect(updateProfile(now, ana, { away: { on: true, until: "2027-01-12" } })).rejects.toMatchObject({
      code: "bad_request",
    });
  });
});

import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { agreeGridChange, proposeGridChange, withdrawGridChange } from "@/server/pricing/grid";
import { agreePrice, offerPrice, reopenPrice, settleOverduePrices, undoPrice } from "@/server/pricing/pricing";
import { finishTask } from "@/server/tasks/tasks";
import { buildState } from "@/server/views/state";
import { sweep } from "@/worker/sweep";
import { at, BIG, fourResidents, MEDIUM, minutesAfter, newTask, NOON, testDb, TINY } from "../support/house";

const now = at(NOON);
const hoursLater = (h: number) => at(minutesAfter(NOON, h * 60));
const task = (id: string) => testDb().task.findUniqueOrThrow({ where: { id } });
const offerOn = (id: string) => testDb().priceProposal.findFirst({ where: { taskId: id, status: "PENDING" } });
const entries = (id: string) => testDb().pointEntry.findMany({ where: { completion: { taskId: id } } });

describe("a personal task", () => {
  it("keeps the first price when several people price it at once", async () => {
    const { ana, bea, cleo, dev } = await fourResidents();
    const id = await newTask(now, ana);
    const results = await Promise.allSettled([
      offerPrice(now, bea, id, TINY),
      offerPrice(now, cleo, id, MEDIUM),
      offerPrice(now, dev, id, BIG),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const winner = [bea, cleo, dev][results.findIndex((r) => r.status === "fulfilled")]!;
    expect((await task(id)).pricedById).toBe(winner.id);
  });

  it("adds the dreaded extra", async () => {
    const { ana, bea } = await fourResidents();
    const id = await newTask(now, ana);
    await offerPrice(now, bea, id, { effort: "BIG", dreaded: true });
    expect((await task(id)).agreedPoints).toBe(15);
  });

  it("pays when the price arrives after the finish", async () => {
    const { ana, bea } = await fourResidents();
    const id = await newTask(now, ana);
    expect(await finishTask(now, ana, id, randomUUID())).toEqual({ points: null });
    expect((await buildState(now, bea)).toPrice).toEqual([id]);
    await offerPrice(hoursLater(2), bea, id, MEDIUM);
    expect((await entries(id)).map((e) => [e.playerId, e.amount])).toEqual([[ana.id, 5]]);
  });

  it("lets the person who priced it take that back for 10 minutes", async () => {
    const { ana, bea, cleo } = await fourResidents();
    const id = await newTask(now, ana);
    await offerPrice(now, bea, id, BIG);
    await expect(undoPrice(now, cleo, id)).rejects.toMatchObject({ code: "not_allowed" });
    await expect(undoPrice(at(minutesAfter(NOON, 11)), bea, id)).rejects.toMatchObject({ code: "undo_expired" });
    await undoPrice(now, bea, id);
    expect((await task(id)).agreedPoints).toBeNull();
  });

  it("keeps a price that has already been paid", async () => {
    const { ana, bea } = await fourResidents();
    const id = await newTask(now, ana);
    await offerPrice(now, bea, id, BIG);
    await finishTask(now, ana, id, randomUUID());
    await expect(undoPrice(now, bea, id)).rejects.toMatchObject({ code: "already_paid" });
  });
});

describe("a shared task", () => {
  it("goes back and forth until someone agrees", async () => {
    const { ana, cleo, dev } = await fourResidents();
    const id = await newTask(now, ana, { scope: "HOUSE" });
    await offerPrice(now, ana, id, TINY);
    const first = (await offerOn(id))!;
    await expect(agreePrice(now, ana, id, first.id)).rejects.toMatchObject({ code: "own_offer" });
    expect((await buildState(now, ana)).toPrice).toEqual([]);
    expect((await buildState(now, cleo)).toPrice).toEqual([id]);

    await offerPrice(now, cleo, id, BIG);
    // Dev still has Ana's offer on screen.
    await expect(agreePrice(now, dev, id, first.id)).rejects.toMatchObject({ code: "offer_changed" });
    await agreePrice(now, dev, id, (await offerOn(id))!.id);
    expect(await task(id)).toMatchObject({ agreedPoints: 10, priceSource: "AGREEMENT" });
  });

  it("puts the earlier offer back when a counter is undone", async () => {
    const { ana, cleo } = await fourResidents();
    const id = await newTask(now, ana, { scope: "HOUSE" });
    await offerPrice(now, ana, id, TINY);
    await offerPrice(now, cleo, id, BIG);
    await undoPrice(now, cleo, id);
    expect(await offerOn(id)).toMatchObject({ points: 2, proposerId: ana.id });
  });

  it("goes back to the offer when an agreement is undone", async () => {
    const { ana, cleo } = await fourResidents();
    const id = await newTask(now, ana, { scope: "HOUSE" });
    await offerPrice(now, ana, id, TINY);
    await agreePrice(now, cleo, id, (await offerOn(id))!.id);
    await undoPrice(now, cleo, id);
    expect((await task(id)).agreedPoints).toBeNull();
    expect(await offerOn(id)).toMatchObject({ points: 2, proposerId: ana.id });
  });
});

describe("after 24 hours without a price", () => {
  it("gives a personal task 5, not a minute early, and pays a finished one", async () => {
    const { ana } = await fourResidents();
    const open = await newTask(now, ana);
    const finished = await newTask(now, ana);
    await finishTask(now, ana, finished, randomUUID());
    await settleOverduePrices(at(minutesAfter(NOON, 24 * 60 - 1)));
    expect((await task(open)).agreedPoints).toBeNull();
    await settleOverduePrices(hoursLater(24));
    expect(await task(open)).toMatchObject({ agreedPoints: 5, priceSource: "FALLBACK" });
    expect((await entries(finished)).map((e) => e.amount)).toEqual([5]);
  });

  it("gives a shared task its last offer, or 5 without one", async () => {
    const { ana } = await fourResidents();
    const [offered, silent] = [await newTask(now, ana, { scope: "HOUSE" }), await newTask(now, ana, { scope: "HOUSE" })];
    await offerPrice(now, ana, offered, BIG);
    await settleOverduePrices(hoursLater(24));
    expect((await task(offered)).agreedPoints).toBe(10);
    expect((await task(silent)).agreedPoints).toBe(5);
  });

  it("starts the 24 hours again at a counter-offer", async () => {
    const { ana, cleo } = await fourResidents();
    const id = await newTask(now, ana, { scope: "HOUSE" });
    await offerPrice(now, ana, id, TINY);
    await offerPrice(hoursLater(23), cleo, id, BIG);
    await settleOverduePrices(hoursLater(24));
    expect((await task(id)).agreedPoints).toBeNull();
    await settleOverduePrices(hoursLater(47));
    expect((await task(id)).agreedPoints).toBe(10);
  });

  it.each([
    ["spring forward", "2027-03-27T12:00:00+01:00", "2027-03-28T13:00:00+02:00"],
    ["autumn back", "2027-10-30T12:00:00+02:00", "2027-10-31T11:00:00+01:00"],
  ])("counts 24 real hours when clocks %s", async (_, start, end) => {
    const { ana } = await fourResidents();
    const id = await newTask(at(start), ana);
    await settleOverduePrices(at(minutesAfter(new Date(end), -1)));
    expect((await task(id)).agreedPoints).toBeNull();
    await settleOverduePrices(at(end));
    expect((await task(id)).agreedPoints).toBe(5);
  });

  it("does the same thing when two workers run at once, or long after a restart", async () => {
    const { ana } = await fourResidents();
    const id = await newTask(now, ana);
    await finishTask(now, ana, id, randomUUID());
    await Promise.all([sweep(hoursLater(90)), sweep(hoursLater(90)), sweep(hoursLater(90))]);
    expect(await entries(id)).toHaveLength(1);
  });
});

describe("a repeating task", () => {
  it("keeps its price until someone reopens it", async () => {
    const { ana, bea } = await fourResidents();
    const id = await newTask(now, ana, { repeat: { kind: "AFTER_DAYS", everyDays: 1 } });
    await offerPrice(now, bea, id, BIG);
    await finishTask(now, ana, id, randomUUID());
    await sweep(hoursLater(24));
    const next = await testDb().task.findFirstOrThrow({ where: { ownerId: ana.id, status: "OPEN" } });
    expect(next).toMatchObject({ agreedPoints: 10, priceSource: "SERIES" });
    await reopenPrice(hoursLater(24), ana, next.id);
    expect((await buildState(hoursLater(24), bea)).toPrice).toEqual([next.id]);
  });

  it("prices a finished copy and the open one together", async () => {
    const { ana, bea } = await fourResidents();
    const id = await newTask(now, ana, { repeat: { kind: "AFTER_DAYS", everyDays: 1 } });
    await finishTask(now, ana, id, randomUUID());
    const nextDay = hoursLater(17); // 05:00, before the 24 hours are up
    await sweep(nextDay);
    const next = await testDb().task.findFirstOrThrow({ where: { ownerId: ana.id, status: "OPEN" } });
    expect(next.agreedPoints).toBeNull();
    await offerPrice(nextDay, bea, id, BIG);
    expect((await task(next.id)).agreedPoints).toBe(10);
    expect((await entries(id)).map((e) => e.amount)).toEqual([10]);
  });
});

describe("the points grid", () => {
  it("changes only when someone else agrees, and leaves agreed prices alone", async () => {
    const { ana, bea, cleo } = await fourResidents();
    const old = await newTask(now, ana);
    await offerPrice(now, bea, old, BIG);
    await proposeGridChange(now, ana, "BIG", 12);
    const change = (await buildState(now, cleo)).gridOffers[0]!;
    await expect(agreeGridChange(now, ana, change.id)).rejects.toMatchObject({ code: "own_offer" });
    expect((await buildState(now, cleo)).grid.BIG).toBe(10);
    await agreeGridChange(now, cleo, change.id);

    const state = await buildState(now, bea);
    expect(state.grid.BIG).toBe(12);
    expect(state.gridNews).toMatchObject([{ effort: "BIG", oldPoints: 10, newPoints: 12 }]);
    expect((await task(old)).agreedPoints).toBe(10);
    const fresh = await newTask(now, ana);
    await offerPrice(now, bea, fresh, BIG);
    expect((await task(fresh)).agreedPoints).toBe(12);
  });

  it("can be withdrawn", async () => {
    const { ana } = await fourResidents();
    await proposeGridChange(now, ana, "TINY", 3);
    await withdrawGridChange(now, ana, (await buildState(now, ana)).gridOffers[0]!.id);
    expect((await buildState(now, ana)).gridOffers).toEqual([]);
  });
});

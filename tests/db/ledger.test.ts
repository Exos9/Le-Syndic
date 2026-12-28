import { randomUUID } from "node:crypto";
import pg from "pg";
import { beforeAll, describe, expect, inject, it } from "vitest";
import { transact } from "@/server/db";
import { balanceOf, lifetimeOf, spend } from "@/server/ledger/ledger";
import { finishTask, undoFinish } from "@/server/tasks/tasks";
import { offerPrice } from "@/server/pricing/pricing";
import { at, BIG, earnPoints, fourResidents, MEDIUM, minutesAfter, newTask, NOON, testDb } from "../support/house";

const db = testDb();
const now = at(NOON);
let house: Awaited<ReturnType<typeof fourResidents>>;
beforeAll(async () => {
  house = await fourResidents();
});

const balance = (id: string) => transact(db, (tx) => balanceOf(tx, id));
const lifetime = (id: string) => transact(db, (tx) => lifetimeOf(tx, id));
const buy = (playerId: string, points: number, key: string = randomUUID()) =>
  transact(db, (tx) => spend(tx, { playerId, points, reason: "Test purchase", idempotencyKey: key, now: NOON }));
const rows = (playerId: string) => db.pointEntry.findMany({ where: { playerId }, orderBy: { id: "asc" } });

describe("finishing pays once", () => {
  it("pays one person when several finish a shared task at the same moment", async () => {
    const { ana, cleo, everyone } = await fourResidents();
    for (let round = 0; round < 5; round++) {
      const id = await newTask(now, ana, { scope: "HOUSE" });
      await offerPrice(now, ana, id, MEDIUM);
      await offerPrice(now, cleo, id, MEDIUM);
      const results = await Promise.allSettled(
        Array.from({ length: 20 }, (_, i) => finishTask(now, i % 2 ? ana : cleo, id, randomUUID())),
      );
      expect(results.some((r) => r.status === "fulfilled")).toBe(true);
      const refused = results.flatMap((r) => (r.status === "rejected" ? [r.reason.code] : []));
      expect(new Set(refused)).toEqual(new Set(["already_done"]));
      const paid = await db.pointEntry.findMany({ where: { completion: { taskId: id } } });
      expect(paid.map((e) => e.amount)).toEqual([5]);
    }
    const total = (await Promise.all(everyone.map((p) => balance(p.id)))).reduce((a, b) => a + b);
    expect(total).toBe(25);
  });

  it("answers a double tap and a retry with the same result", async () => {
    const { ana, bea } = house;
    const before = await balance(ana.id);
    const id = await newTask(now, ana);
    await offerPrice(now, bea, id, BIG);
    const key = randomUUID();
    const [first, second] = await Promise.all([finishTask(now, ana, id, key), finishTask(now, ana, id, key)]);
    expect(first).toEqual({ points: 10 });
    expect(second).toEqual({ points: 10 });
    expect(await finishTask(now, ana, id, key)).toEqual({ points: 10 });
    expect(await balance(ana.id)).toBe(before + 10);
  });
});

describe("spending", () => {
  it("cannot overdraw with simultaneous purchases", async () => {
    const { ana, bea } = await fourResidents();
    for (let i = 0; i < 5; i++) await earnPoints(now, ana, bea); // 50 points
    const results = await Promise.allSettled(Array.from({ length: 10 }, () => buy(ana.id, 40)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await balance(ana.id)).toBe(10);
  });

  it("takes points once for one purchase key", async () => {
    const { ana, bea } = await fourResidents();
    for (let i = 0; i < 2; i++) await earnPoints(now, ana, bea);
    const key = randomUUID();
    await Promise.all([buy(ana.id, 5, key), buy(ana.id, 5, key), buy(ana.id, 5, key)]);
    expect(await balance(ana.id)).toBe(15);
  });

  it("does not change the lifetime score", async () => {
    const { ana, bea } = await fourResidents();
    await earnPoints(now, ana, bea);
    await buy(ana.id, 7);
    expect([await balance(ana.id), await lifetime(ana.id)]).toEqual([3, 10]);
  });
});

describe("undo", () => {
  it("writes a linked reversal, and the task can be finished and paid again", async () => {
    const { ana, bea } = await fourResidents();
    const id = await earnPoints(now, ana, bea);
    await undoFinish(now, ana, id);
    const [earned, reversal] = await rows(ana.id);
    expect(reversal).toMatchObject({ amount: -10, kind: "EARN_REVERSAL", reversesId: earned!.id });
    expect([await balance(ana.id), await lifetime(ana.id)]).toEqual([0, 0]);
    await finishTask(now, ana, id, randomUUID());
    expect([await balance(ana.id), await lifetime(ana.id)]).toEqual([10, 10]);
  });

  it("reverses once when tapped twice at the same moment", async () => {
    const { ana, bea } = await fourResidents();
    await earnPoints(now, ana, bea);
    const id = await earnPoints(now, ana, bea);
    await Promise.all([undoFinish(now, ana, id), undoFinish(now, ana, id)]);
    expect(await balance(ana.id)).toBe(10);
  });

  it("is refused after the points are spent, and changes nothing", async () => {
    const { ana, bea } = await fourResidents();
    const id = await earnPoints(now, ana, bea);
    await buy(ana.id, 5);
    const snapshot = async () => ({
      entries: await rows(ana.id),
      task: await db.task.findUnique({ where: { id }, include: { completions: true } }),
    });
    const before = await snapshot();
    await expect(undoFinish(now, ana, id)).rejects.toMatchObject({ code: "points_spent" });
    expect(await snapshot()).toEqual(before);
  });

  it("works at 10 minutes and is refused after that", async () => {
    const { ana, bea } = await fourResidents();
    const id = await earnPoints(now, ana, bea);
    await expect(undoFinish(at(minutesAfter(NOON, 10.1)), ana, id)).rejects.toMatchObject({ code: "undo_expired" });
    await undoFinish(at(minutesAfter(NOON, 10)), ana, id);
    expect(await balance(ana.id)).toBe(0);
  });

  it("does not let a late retry finish a task that was undone", async () => {
    const { ana } = await fourResidents();
    const id = await newTask(now, ana);
    const key = randomUUID();
    await finishTask(now, ana, id, key);
    await undoFinish(now, ana, id);
    await expect(finishTask(now, ana, id, key)).rejects.toMatchObject({ code: "not_open" });
  });

  it("is only for the person who finished the task", async () => {
    const { ana, bea } = await fourResidents();
    const id = await newTask(now, ana, { scope: "HOUSE" });
    await finishTask(now, ana, id, randomUUID());
    await expect(undoFinish(now, bea, id)).rejects.toMatchObject({ code: "not_allowed" });
  });
});

describe("rules held by the database itself", () => {
  const run = async (url: string, sql: string) => {
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      return await client.query(sql);
    } finally {
      await client.end();
    }
  };

  it("refuses to change or delete entries, even for the database owner", async () => {
    await earnPoints(now, house.ana, house.bea);
    for (const sql of ['UPDATE "PointEntry" SET amount = 999', 'DELETE FROM "PointEntry"', 'TRUNCATE "PointEntry"']) {
      await expect(run(inject("appUrl"), sql)).rejects.toThrow(/permission denied/);
      await expect(run(inject("ownerUrl"), sql)).rejects.toThrow(/append-only/);
    }
  });

  it("refuses an entry that would go below zero", async () => {
    const { ana } = await fourResidents();
    await expect(
      db.pointEntry.create({
        data: { playerId: ana.id, amount: -1, kind: "SPEND", reason: "x", idempotencyKey: "x", createdAt: NOON },
      }),
    ).rejects.toThrow(/below zero/);
  });
});

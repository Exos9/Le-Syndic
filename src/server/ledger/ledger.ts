// The only code that writes point entries. Rows are never changed or deleted;
// the database refuses both, and refuses any entry that would go below zero.
import type { EntryKind, PointEntry } from "@/generated/prisma/client";
import type { Tx } from "../db";
import { AppError } from "../errors";

interface NewEntry {
  playerId: string;
  amount: number;
  kind: EntryKind;
  reason: string;
  idempotencyKey: string;
  now: Date;
  completionId?: string;
  reversesId?: string;
}

/** Entries for one player are written one at a time. */
async function lockPlayer(tx: Tx, playerId: string) {
  await tx.$queryRaw`SELECT 1 FROM "Player" WHERE "id" = ${playerId}::uuid FOR UPDATE`;
}

export async function balanceOf(tx: Tx, playerId: string): Promise<number> {
  const sum = await tx.pointEntry.aggregate({ where: { playerId }, _sum: { amount: true } });
  return sum._sum.amount ?? 0;
}

/** Earned entries and their reversals. Spending never changes it. */
export async function lifetimeOf(tx: Tx, playerId: string): Promise<number> {
  const sum = await tx.pointEntry.aggregate({
    where: { playerId, kind: { in: ["EARN", "EARN_REVERSAL"] } },
    _sum: { amount: true },
  });
  return sum._sum.amount ?? 0;
}

async function append(tx: Tx, entry: NewEntry, tooLittle: "points_spent" | "not_enough_points"): Promise<PointEntry> {
  await lockPlayer(tx, entry.playerId);
  const existing = await tx.pointEntry.findUnique({
    where: { playerId_idempotencyKey: { playerId: entry.playerId, idempotencyKey: entry.idempotencyKey } },
  });
  if (existing) return existing;
  if (entry.amount < 0 && (await balanceOf(tx, entry.playerId)) + entry.amount < 0) {
    throw new AppError(tooLittle);
  }
  const { now, ...data } = entry;
  return tx.pointEntry.create({ data: { ...data, createdAt: now } });
}

/** Pays for one completion. Paying it again returns the first entry. */
export function earn(
  tx: Tx,
  input: { playerId: string; points: number; reason: string; completionId: string; now: Date },
) {
  return append(
    tx,
    {
      playerId: input.playerId,
      amount: input.points,
      kind: "EARN",
      reason: input.reason,
      completionId: input.completionId,
      idempotencyKey: `earn:${input.completionId}`,
      now: input.now,
    },
    "not_enough_points",
  );
}

/** Takes back exactly one earned entry. Refused if those points are spent. */
export function reverseEarn(tx: Tx, entry: PointEntry, now: Date) {
  return append(
    tx,
    {
      playerId: entry.playerId,
      amount: -entry.amount,
      kind: "EARN_REVERSAL",
      reason: entry.reason,
      completionId: entry.completionId ?? undefined,
      reversesId: entry.id,
      idempotencyKey: `reverse:${entry.id}`,
      now,
    },
    "points_spent",
  );
}

/** Used by the Shop from Phase 2. The caller chooses the key, one per purchase. */
export function spend(
  tx: Tx,
  input: { playerId: string; points: number; reason: string; idempotencyKey: string; now: Date },
) {
  return append(
    tx,
    {
      playerId: input.playerId,
      amount: -input.points,
      kind: "SPEND",
      reason: input.reason,
      idempotencyKey: `spend:${input.idempotencyKey}`,
      now: input.now,
    },
    "not_enough_points",
  );
}

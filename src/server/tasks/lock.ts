import type { Player, Household, Task } from "@/generated/prisma/client";
import type { Tx } from "../db";
import { AppError } from "../errors";
import { visibleTasks } from "../permissions/permissions";

/** The signed-in resident, as every rule receives them. */
export type Actor = Player & { household: Household };

/**
 * Finds a task this person may see and locks it for the rest of the
 * transaction. A task they may not see is "not found", like one that never was.
 * Lock order everywhere is task, then series, then player.
 */
export async function lockTask(tx: Tx, actor: Actor, taskId: string): Promise<Task> {
  const seen = await tx.task.findFirst({ where: { AND: [{ id: taskId }, visibleTasks(actor)] }, select: { id: true } });
  if (!seen) throw new AppError("not_found");
  return relock(tx, taskId);
}

/** Locks a task without a permission check, for scheduled work. */
export async function relock(tx: Tx, taskId: string): Promise<Task> {
  await tx.$queryRaw`SELECT 1 FROM "Task" WHERE "id" = ${taskId}::uuid FOR UPDATE`;
  return tx.task.findUniqueOrThrow({ where: { id: taskId } });
}

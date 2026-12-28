// Who can see and do what. Every read of tasks goes through visibleTasks().
import type { Player, Prisma, Task } from "@/generated/prisma/client";

export type Viewer = Pick<Player, "id" | "householdId" | "floorId">;
type TaskFacts = Pick<Task, "householdId" | "scope" | "ownerId" | "floorId" | "createdById">;

/** Personal and house tasks are visible to the whole house, floor tasks to that floor. */
export function visibleTasks(viewer: Viewer): Prisma.TaskWhereInput {
  return {
    householdId: viewer.householdId,
    OR: [{ scope: { in: ["PERSON", "HOUSE"] } }, { scope: "FLOOR", floorId: viewer.floorId }],
  };
}

export function canSee(viewer: Viewer, task: TaskFacts): boolean {
  if (task.householdId !== viewer.householdId) return false;
  return task.scope !== "FLOOR" || task.floorId === viewer.floorId;
}

/** The task is this person's to do: their own, their floor's or the house's. */
export function canFinish(viewer: Viewer, task: TaskFacts): boolean {
  if (!canSee(viewer, task)) return false;
  return task.scope !== "PERSON" || task.ownerId === viewer.id;
}

/** Owners never price their own tasks. Shared tasks are priced by those who share them. */
export function canPrice(viewer: Viewer, task: TaskFacts): boolean {
  if (!canSee(viewer, task)) return false;
  return task.scope !== "PERSON" || task.ownerId !== viewer.id;
}

export function canEdit(viewer: Viewer, task: TaskFacts): boolean {
  return canFinish(viewer, task) || (canSee(viewer, task) && task.createdById === viewer.id);
}

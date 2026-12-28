import type { NextRequest } from "next/server";
import { readBody, respond } from "@/server/http";
import { newTask } from "@/server/schemas";
import { createTask } from "@/server/tasks/tasks";

export const POST = (request: NextRequest) =>
  respond(request, async (ctx, actor) => ({ id: await createTask(ctx, actor, await readBody(request, newTask)) }));

import type { NextRequest } from "next/server";
import { AppError } from "@/server/errors";
import { readBody, readId, respond } from "@/server/http";
import { agreePrice, offerPrice, reopenPrice, undoPrice } from "@/server/pricing/pricing";
import * as schemas from "@/server/schemas";
import { archiveTask, editTask, finishTask, restoreTask, undoFinish } from "@/server/tasks/tasks";
import { moveInToday, placeInToday } from "@/server/tasks/today";
import type { Ctx } from "@/server/db";

type Actor = Parameters<typeof finishTask>[1];
type Action = (ctx: Ctx, actor: Actor, id: string, request: NextRequest) => Promise<unknown>;

const ACTIONS = new Map<string, Action>([
  ["done", async (ctx, actor, id, r) => finishTask(ctx, actor, id, (await readBody(r, schemas.requestKey)).requestKey)],
  ["undo-done", undoFinish],
  ["first", async (ctx, actor, id) => ({ previous: await moveInToday(ctx, actor, id, "front") })],
  ["later", async (ctx, actor, id) => ({ previous: await moveInToday(ctx, actor, id, "back") })],
  ["place", async (ctx, actor, id, r) => placeInToday(ctx, actor, id, (await readBody(r, schemas.position)).position)],
  ["price", async (ctx, actor, id, r) => ({ outcome: await offerPrice(ctx, actor, id, await readBody(r, schemas.priceChoice)) })],
  ["agree", async (ctx, actor, id, r) => agreePrice(ctx, actor, id, (await readBody(r, schemas.agreement)).offerId)],
  ["undo-price", undoPrice],
  ["reopen-price", reopenPrice],
  ["edit", async (ctx, actor, id, r) => editTask(ctx, actor, id, await readBody(r, schemas.taskDetails))],
  ["archive", archiveTask],
  ["restore", restoreTask],
]);

export const POST = (request: NextRequest, { params }: RouteContext<"/api/tasks/[id]/[action]">) =>
  respond(request, async (ctx, actor) => {
    const { id, action } = await params;
    const run = ACTIONS.get(action);
    if (!run) throw new AppError("not_found");
    return run(ctx, actor, readId(id), request);
  });

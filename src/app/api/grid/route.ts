import type { NextRequest } from "next/server";
import { readBody, respond } from "@/server/http";
import { proposeGridChange } from "@/server/pricing/grid";
import { gridChange } from "@/server/schemas";

export const POST = (request: NextRequest) =>
  respond(request, async (ctx, actor) => {
    const { effort, points } = await readBody(request, gridChange);
    return proposeGridChange(ctx, actor, effort, points);
  });

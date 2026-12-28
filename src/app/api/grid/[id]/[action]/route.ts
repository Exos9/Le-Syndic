import type { NextRequest } from "next/server";
import { AppError } from "@/server/errors";
import { readId, respond } from "@/server/http";
import { agreeGridChange, withdrawGridChange } from "@/server/pricing/grid";

export const POST = (request: NextRequest, { params }: RouteContext<"/api/grid/[id]/[action]">) =>
  respond(request, async (ctx, actor) => {
    const { id, action } = await params;
    if (action === "agree") return agreeGridChange(ctx, actor, readId(id));
    if (action === "withdraw") return withdrawGridChange(ctx, actor, readId(id));
    throw new AppError("not_found");
  });

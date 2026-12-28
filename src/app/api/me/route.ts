import type { NextRequest } from "next/server";
import { readBody, respond } from "@/server/http";
import { updateProfile } from "@/server/players";
import { profileChange } from "@/server/schemas";

export const PATCH = (request: NextRequest) =>
  respond(request, async (ctx, actor) => updateProfile(ctx, actor, await readBody(request, profileChange)));

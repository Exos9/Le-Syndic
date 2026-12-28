import type { NextRequest } from "next/server";
import { renewSession, SESSION_COOKIE } from "@/server/auth/session";
import { currentCtx, respond, sessionCookie } from "@/server/http";
import { buildState } from "@/server/views/state";

export async function GET(request: NextRequest) {
  const response = await respond(request, buildState);
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (response.ok && token && (await renewSession(currentCtx(), token))) {
    response.cookies.set(SESSION_COOKIE, token, sessionCookie());
  }
  return response;
}

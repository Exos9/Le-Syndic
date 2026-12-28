import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, signOut } from "@/server/auth/session";
import { currentCtx, respond } from "@/server/http";

export async function POST(request: NextRequest) {
  const response = await respond(request, async () => null);
  if (response.ok) {
    await signOut(currentCtx(), request.cookies.get(SESSION_COOKIE)?.value);
    response.cookies.delete(SESSION_COOKIE);
  }
  return response as NextResponse;
}

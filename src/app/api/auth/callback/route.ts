import { NextResponse, type NextRequest } from "next/server";
import { finishLogin, LOGIN_COOKIE } from "@/server/auth/oidc";
import { SESSION_COOKIE, signIn } from "@/server/auth/session";
import { appOrigin } from "@/server/config";
import { currentCtx, sessionCookie } from "@/server/http";

export async function GET(request: NextRequest) {
  const go = (path: string) => {
    const response = NextResponse.redirect(new URL(path, appOrigin()));
    response.cookies.delete({ name: LOGIN_COOKIE, path: "/api/auth" });
    return response;
  };

  let subject: string;
  try {
    subject = await finishLogin(request.nextUrl.search, request.cookies.get(LOGIN_COOKIE)?.value);
  } catch (error) {
    // Authentik also lands here when it refuses someone.
    console.error("sign-in failed:", error instanceof Error ? error.message : "unknown");
    return go("/sign-in?problem=failed");
  }

  const token = await signIn(currentCtx(), subject);
  if (!token) {
    // The subject is what `pnpm house add-resident` needs to approve this account.
    console.warn(`sign-in refused: no active resident has the subject ${JSON.stringify(subject)}`);
    return go("/sign-in?problem=not-a-resident");
  }
  const response = go("/");
  response.cookies.set(SESSION_COOKIE, token, sessionCookie());
  return response;
}

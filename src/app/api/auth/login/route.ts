import { NextResponse } from "next/server";
import { LOGIN_COOKIE, startLogin } from "@/server/auth/oidc";
import { appOrigin, isSecure } from "@/server/config";

export async function GET() {
  try {
    const { url, cookie } = await startLogin();
    const response = NextResponse.redirect(url);
    response.cookies.set(LOGIN_COOKIE, cookie, {
      httpOnly: true,
      sameSite: "lax",
      secure: isSecure(),
      path: "/api/auth",
      maxAge: 600,
    });
    return response;
  } catch (error) {
    console.error("sign-in could not start", error);
    return NextResponse.redirect(new URL("/sign-in?problem=unavailable", appOrigin()));
  }
}

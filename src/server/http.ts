import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { cache } from "react";
import { z } from "zod";
import { actorFor, SESSION_COOKIE, SESSION_DAYS } from "./auth/session";
import { appOrigin, isSecure } from "./config";
import { getDb, type Ctx } from "./db";
import { AppError } from "./errors";
import type { Actor } from "./tasks/lock";

export const currentCtx = (): Ctx => ({ db: getDb(), now: new Date() });

export const sessionCookie = () => ({
  httpOnly: true,
  sameSite: "lax" as const,
  secure: isSecure(),
  path: "/",
  maxAge: SESSION_DAYS * 86_400,
});

/** The signed-in resident, looked up once per request. */
export const currentActor = cache(async (): Promise<Actor | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return token ? actorFor(currentCtx(), token) : null;
});

/** Wraps an API route: signed-in residents only, plain errors, nothing cached. */
export async function respond(request: NextRequest, work: (ctx: Ctx, actor: Actor) => Promise<unknown>) {
  const headers = { "Cache-Control": "no-store" };
  try {
    // Browsers always send Origin with a write, so another site cannot make one.
    if (request.method !== "GET" && request.headers.get("origin") !== appOrigin()) throw new AppError("not_allowed");
    const actor = await currentActor();
    if (!actor) throw new AppError("not_signed_in");
    return NextResponse.json((await work(currentCtx(), actor)) ?? null, { headers });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.code }, { status: error.status, headers });
    }
    console.error(request.method, request.nextUrl.pathname, error);
    return NextResponse.json({ error: "unexpected" }, { status: 500, headers });
  }
}

export async function readBody<T extends z.ZodType>(request: NextRequest, schema: T): Promise<z.infer<T>> {
  const parsed = schema.safeParse(await request.json().catch(() => undefined));
  if (!parsed.success) throw new AppError("bad_request");
  return parsed.data;
}

export function readId(id: string): string {
  if (!z.uuid().safeParse(id).success) throw new AppError("not_found");
  return id;
}

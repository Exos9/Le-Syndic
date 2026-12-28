import { createHash, randomBytes } from "node:crypto";
import type { Ctx } from "../db";
import type { Actor } from "../tasks/lock";

export const SESSION_COOKIE = "le_syndic_session";
const DAY_MS = 86_400_000;
export const SESSION_DAYS = 90;

// Only the hash is stored, so a copy of the database cannot sign anyone in.
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

/**
 * Signs in the approved resident with this Authentik subject. Anyone else gets
 * null, however valid their Authentik account is.
 */
export async function signIn(ctx: Ctx, oidcSubject: string): Promise<string | null> {
  const player = await ctx.db.player.findFirst({ where: { oidcSubject, status: "ACTIVE" } });
  if (!player) return null;
  const token = randomBytes(32).toString("base64url");
  await ctx.db.session.create({
    data: {
      playerId: player.id,
      tokenHash: hash(token),
      createdAt: ctx.now,
      expiresAt: new Date(ctx.now.getTime() + SESSION_DAYS * DAY_MS),
    },
  });
  return token;
}

/** Checked on every request, so archiving someone locks them out at once. */
export async function actorFor(ctx: Ctx, token: string | undefined): Promise<Actor | null> {
  if (!token) return null;
  const session = await ctx.db.session.findUnique({
    where: { tokenHash: hash(token) },
    include: { player: { include: { household: true } } },
  });
  if (!session || session.expiresAt <= ctx.now || session.player.status !== "ACTIVE") return null;
  return session.player;
}

/** Keeps people who use the app signed in. Returns true when the cookie needs renewing. */
export async function renewSession(ctx: Ctx, token: string): Promise<boolean> {
  const renewed = await ctx.db.session.updateMany({
    where: { tokenHash: hash(token), expiresAt: { lt: new Date(ctx.now.getTime() + (SESSION_DAYS - 7) * DAY_MS) } },
    data: { expiresAt: new Date(ctx.now.getTime() + SESSION_DAYS * DAY_MS) },
  });
  return renewed.count > 0;
}

export async function signOut(ctx: Ctx, token: string | undefined): Promise<void> {
  if (token) await ctx.db.session.deleteMany({ where: { tokenHash: hash(token) } });
}

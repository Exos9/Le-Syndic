import * as oidc from "openid-client";
import { appOrigin, oidcSettings } from "../config";

export const LOGIN_COOKIE = "le_syndic_login";

interface LoginAttempt {
  state: string;
  nonce: string;
  verifier: string;
}

let discovered: Promise<oidc.Configuration> | undefined;

function configuration(): Promise<oidc.Configuration> {
  const { issuer, clientId, clientSecret } = oidcSettings();
  const local = issuer.protocol === "http:" && ["localhost", "127.0.0.1"].includes(issuer.hostname);
  discovered ??= oidc
    .discovery(issuer, clientId, clientSecret, undefined, local ? { execute: [oidc.allowInsecureRequests] } : undefined)
    .catch((error: unknown) => {
      // Try again at the next sign-in instead of remembering the failure.
      discovered = undefined;
      throw error;
    });
  return discovered;
}

/** Where to send the browser, and what to remember until it comes back. */
export async function startLogin(): Promise<{ url: URL; cookie: string }> {
  const config = await configuration();
  const attempt: LoginAttempt = {
    state: oidc.randomState(),
    nonce: oidc.randomNonce(),
    verifier: oidc.randomPKCECodeVerifier(),
  };
  const url = oidc.buildAuthorizationUrl(config, {
    redirect_uri: oidcSettings().redirectUri,
    scope: "openid",
    state: attempt.state,
    nonce: attempt.nonce,
    code_challenge: await oidc.calculatePKCECodeChallenge(attempt.verifier),
    code_challenge_method: "S256",
  });
  return { url, cookie: Buffer.from(JSON.stringify(attempt)).toString("base64url") };
}

/** Checks the answer from Authentik and returns the account's subject. */
export async function finishLogin(search: string, cookie: string | undefined): Promise<string> {
  if (!cookie) throw new Error("no sign-in in progress");
  const attempt = JSON.parse(Buffer.from(cookie, "base64url").toString()) as LoginAttempt;
  // Behind the proxy the request URL is internal; the registered one is public.
  const tokens = await oidc.authorizationCodeGrant(
    await configuration(),
    new URL(`/api/auth/callback${search}`, appOrigin()),
    { expectedState: attempt.state, expectedNonce: attempt.nonce, pkceCodeVerifier: attempt.verifier, idTokenExpected: true },
  );
  return tokens.claims()!.sub;
}

// A stand-in for Authentik: a real OpenID Connect server on localhost that
// signs in whatever subject you type. Tests and `pnpm demo` only.
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import Provider from "oidc-provider";

export const CLIENT = { id: "le-syndic-local", secret: randomUUID() };

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export async function startIdentity(port: number, appUrl: string, suggestions: { label: string; subject: string }[] = []) {
  const issuer = `http://localhost:${port}`;
  const provider = new Provider(issuer, {
    clients: [
      { client_id: CLIENT.id, client_secret: CLIENT.secret, redirect_uris: [`${appUrl}/api/auth/callback`] },
    ],
    cookies: { keys: [randomUUID()] },
    features: { devInteractions: { enabled: false } },
    findAccount: (_ctx, id) => ({ accountId: id, claims: () => ({ sub: id }) }),
    interactions: { url: (_ctx, interaction) => `/login/${interaction.uid}` },
    // Every account may use the app here, like an Authentik app with no
    // restriction. Refusing non-residents is the app's own job.
    loadExistingGrant: async (ctx) => {
      const grant = new ctx.oidc.provider.Grant({
        clientId: ctx.oidc.client!.clientId,
        accountId: ctx.oidc.session!.accountId,
      });
      grant.addOIDCScope("openid");
      await grant.save();
      return grant;
    },
  });

  const handle = provider.callback();
  const server = createServer(async (req, res) => {
    if (!req.url?.startsWith("/login/")) return handle(req, res);
    if (req.method === "POST") {
      let body = "";
      for await (const chunk of req) body += chunk;
      const accountId = new URLSearchParams(body).get("subject")!;
      return provider.interactionFinished(req, res, { login: { accountId, remember: false } });
    }
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.end(`<!doctype html><meta name="viewport" content="width=device-width"><title>Local sign-in</title>
      <h1>Local sign-in</h1><p>This stands in for Authentik.</p>
      ${suggestions.map((s) => `<form method="post"><button name="subject" value="${escape(s.subject)}">${escape(s.label)}</button></form>`).join("<br>")}
      <form method="post"><p><label>Subject <input name="subject" required></label> <button>Continue</button></p></form>`);
  });
  await new Promise<void>((resolve) => server.listen(port, resolve));
  return { issuer, close: () => server.close() };
}

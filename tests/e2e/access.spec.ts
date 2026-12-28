// Who gets in, and what the API really sends. Read off the raw responses.
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { call, db, makeHouse, openAs, signIn } from "./helpers";

test("a valid account that is not a resident cannot sign in", async ({ page, context }) => {
  await signIn(page, `stranger-${randomUUID()}`);
  await expect(page.locator("p[role=alert]")).toContainText("not a resident");
  expect((await context.cookies()).some((c) => c.name === "le_syndic_session")).toBe(false);
  expect((await context.request.get("/api/state")).status()).toBe(401);
  await page.goto("/lists");
  await expect(page).toHaveURL(/\/sign-in/);
});

test("invited and archived accounts cannot sign in, and archiving ends a session at once", async ({ browser }) => {
  const { Ana } = await makeHouse({ up: ["Ana"], down: ["Cleo"] });
  const ana = await openAs(browser, Ana!.subject);
  expect((await ana.context.request.get("/api/state")).status()).toBe(200);
  for (const status of ["ARCHIVED", "INVITED"] as const) {
    await db().player.update({ where: { id: Ana!.id }, data: { status } });
    expect((await ana.context.request.get("/api/state")).status()).toBe(401);
    const page = await browser.newPage();
    await signIn(page, Ana!.subject);
    await expect(page.locator("p[role=alert]")).toContainText("not a resident");
  }
});

test("signing out ends the session on the server", async ({ browser }) => {
  const { Ana } = await makeHouse({ up: ["Ana"], down: ["Cleo"] });
  const { context, page } = await openAs(browser, Ana!.subject);
  const cookies = await context.cookies();
  await page.goto("/settings");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
  await context.addCookies(cookies);
  expect((await context.request.get("/api/state")).status()).toBe(401);
});

test("a sign-in answer that this browser did not ask for is refused", async ({ page }) => {
  await page.goto("/api/auth/callback?code=stolen&state=guess");
  await expect(page.locator("p[role=alert]")).toContainText("did not work");
});

test("every route needs a session, and writes need our own origin", async ({ browser, request }) => {
  const { Ana } = await makeHouse({ up: ["Ana"], down: ["Cleo"] });
  const id = randomUUID();
  for (const path of ["state", "history"]) expect((await request.get(`/api/${path}`)).status()).toBe(401);
  for (const path of ["tasks", `tasks/${id}/done`, "grid", `grid/${id}/agree`, "auth/logout"]) {
    const response = await request.post(`/api/${path}`, { data: {}, headers: { Origin: "http://localhost:3100" } });
    expect(response.status(), path).toBe(401);
  }
  const ana = await openAs(browser, Ana!.subject);
  const forged = await call(ana.context, "tasks", { title: "Forged", scope: "HOUSE" }, "https://evil.example");
  expect(forged.status).toBe(403);
  expect(await (await ana.context.request.get("/api/state")).text()).not.toContain("Forged");
});

test("with four residents, nobody is sent another floor's items", async ({ browser }) => {
  const people = await makeHouse({ up: ["Ana", "Bea"], down: ["Cleo", "Dev"] });
  const names = ["Ana", "Bea", "Cleo", "Dev"] as const;
  const open = Object.fromEntries(
    await Promise.all(names.map(async (name) => [name, await openAs(browser, people[name]!.subject)] as const)),
  );
  const add = async (name: string, body: object) => {
    const response = await call(open[name]!.context, "tasks", body);
    expect(response.status).toBe(200);
    return (JSON.parse(response.text) as { id: string }).id;
  };
  const upstairs = await add("Ana", { title: "UPSTAIRS-SECRET", notes: "UP-NOTE", topic: "UP-TOPIC", scope: "FLOOR" });
  const downstairs = await add("Dev", { title: "DOWNSTAIRS-SECRET", notes: "DOWN-NOTE", topic: "DOWN-TOPIC", scope: "FLOOR" });
  const personal = await add("Bea", { title: "BEA-PERSONAL", scope: "PERSON" });
  const house = await add("Cleo", { title: "HOUSE-TASK", scope: "HOUSE" });

  // Priced, finished and paid, so the ledger and history have them too.
  const price = { effort: "BIG", dreaded: false };
  await call(open.Ana!.context, `tasks/${upstairs}/price`, price);
  await call(open.Bea!.context, `tasks/${upstairs}/price`, price);
  expect((await call(open.Bea!.context, `tasks/${upstairs}/done`, { requestKey: randomUUID() })).text).toBe('{"points":10}');

  const secrets = {
    up: ["UPSTAIRS-SECRET", "UP-NOTE", "UP-TOPIC", upstairs],
    down: ["DOWNSTAIRS-SECRET", "DOWN-NOTE", "DOWN-TOPIC", downstairs],
  };
  for (const name of names) {
    const { context } = open[name]!;
    const mine = name === "Ana" || name === "Bea" ? "up" : "down";
    const hidden = secrets[mine === "up" ? "down" : "up"];
    const everything = [];
    for (const path of ["/api/state", "/api/history", "/", "/lists", "/prices", "/settings", ...names.map((n) => `/residents/${people[n]!.id}`)]) {
      const response = await context.request.get(path);
      expect(response.status(), path).toBe(200);
      everything.push(await response.text());
    }
    const sent = everything.join("\n");
    for (const secret of hidden) expect(sent, `${name} must not get ${secret}`).not.toContain(secret);
    for (const shown of [secrets[mine][0]!, personal, house]) expect(sent, `${name} should get ${shown}`).toContain(shown);

    // Asking for a hidden task looks the same as asking for one that never was.
    const target = mine === "up" ? downstairs : upstairs;
    for (const action of ["done", "undo-done", "first", "later", "price", "agree", "undo-price", "reopen-price", "archive", "restore"]) {
      const body = { requestKey: randomUUID(), offerId: randomUUID(), ...price };
      const real = await call(context, `tasks/${target}/${action}`, body);
      const invented = await call(context, `tasks/${randomUUID()}/${action}`, body);
      expect(real, action).toEqual(invented);
      expect(real.status, action).toBe(404);
    }
  }

  // Reasons in the points history go to their owner only.
  expect(await (await open.Ana!.context.request.get("/api/history")).text()).toBe("[]");
  expect(await (await open.Bea!.context.request.get("/api/history")).text()).toContain("UPSTAIRS-SECRET");
  // Sign-in details never leave the server.
  const state = await (await open.Ana!.context.request.get("/api/state")).text();
  for (const name of names) expect(state).not.toContain(people[name]!.subject);
});

test("two phones finishing one shared task at the same moment pay once", async ({ browser }) => {
  const people = await makeHouse({ up: ["Ana"], down: ["Cleo"] });
  const [ana, cleo] = await Promise.all([openAs(browser, people.Ana!.subject), openAs(browser, people.Cleo!.subject)]);
  const { id } = JSON.parse((await call(ana.context, "tasks", { title: "Bins", scope: "HOUSE" })).text) as { id: string };
  const price = { effort: "MEDIUM", dreaded: false };
  await call(ana.context, `tasks/${id}/price`, price);
  await call(cleo.context, `tasks/${id}/price`, price);
  const results = await Promise.all(
    Array.from({ length: 20 }, (_, i) => call((i % 2 ? ana : cleo).context, `tasks/${id}/done`, { requestKey: randomUUID() })),
  );
  expect(results.every((r) => r.status === 200 || r.status === 409)).toBe(true);
  const paid = await db().pointEntry.findMany({ where: { completion: { taskId: id } } });
  expect(paid.map((entry) => entry.amount)).toEqual([5]);
});

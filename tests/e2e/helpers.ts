import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { createDb, type Db } from "@/server/db";
import { addResident, createHousehold } from "@/server/households";
import { STACK_FILE } from "../support/stack-file";

let shared: Db | undefined;
export const db = () =>
  (shared ??= createDb((JSON.parse(readFileSync(STACK_FILE, "utf8")) as { databaseUrl: string }).databaseUrl));

/** A new house per test, in the same running app. */
export async function makeHouse(names: { up: string[]; down: string[] }) {
  const house = await createHousehold(db(), `House ${randomUUID()}`, ["Upstairs", "Downstairs"]);
  const people: Record<string, { id: string; subject: string }> = {};
  for (const [floor, residents] of [names.up, names.down].entries()) {
    for (const name of residents) {
      const subject = `${name}-${randomUUID()}`;
      const player = await addResident(db(), {
        householdId: house.id,
        floorId: house.floors[floor]!.id,
        name,
        oidcSubject: subject,
        founder: residents[0] === name,
      });
      people[name] = { id: player.id, subject };
    }
  }
  return people;
}

/** Goes through the real sign-in: app, identity server, back to the app. */
export async function signIn(page: Page, subject: string) {
  await page.goto("/sign-in");
  await page.getByRole("link", { name: "Sign in" }).click();
  await page.getByLabel("Subject").fill(subject);
  await page.getByRole("button", { name: "Continue" }).click();
}

export async function openAs(browser: Browser, subject: string, options: Parameters<Browser["newContext"]>[0] = {}) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  await signIn(page, subject);
  await expect(page.getByRole("navigation", { name: "Screens" })).toBeVisible();
  return { context, page };
}

/** Calls the API with a signed-in browser's cookies, as the app does. */
export async function call(context: BrowserContext, path: string, body?: unknown, origin = "http://localhost:3100") {
  const response = await context.request.post(`/api/${path}`, { data: body ?? {}, headers: { Origin: origin } });
  return { status: response.status(), text: await response.text() };
}

// Phase 1 from start to finish, with two people on two phones.
import { expect, test, type Page } from "@playwright/test";
import { makeHouse, openAs } from "./helpers";

const score = (page: Page, name: string) => page.getByRole("link", { name: new RegExp(`points? ${name}\\b`) });
const refocus = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event("focus")));

test("add, price, finish, undo and share tasks", async ({ browser }) => {
  const people = await makeHouse({ up: ["Ana"], down: ["Cleo"] });
  const [{ page: ana }, { page: cleo }] = await Promise.all([
    openAs(browser, people.Ana!.subject),
    openAs(browser, people.Cleo!.subject),
  ]);

  // Ana adds a task with only a title.
  await ana.getByRole("link", { name: "Lists", exact: true }).click();
  await ana.getByLabel("Add a task", { exact: true }).fill("Call the insurance");
  await ana.keyboard.press("Enter");
  await expect(ana.getByRole("status")).toContainText("Added: Call the insurance.");
  // The floor option stays hidden while she lives there alone.
  await ana.getByRole("button", { name: "Ours" }).click();
  await expect(ana.getByRole("heading", { name: "My floor" })).toHaveCount(0);

  // Cleo sees that a price is needed, and sets it.
  await refocus(cleo);
  await cleo.getByRole("link", { name: "Set points" }).click();
  await expect(cleo.getByText("For Ana")).toBeVisible();
  await cleo.getByLabel(/Dreaded/).check();
  await cleo.getByRole("button", { name: "Big 15" }).click();
  await expect(cleo.getByRole("status")).toContainText("Call the insurance: 15 points.");

  // One tap from opening the app finishes it, without scrolling.
  await ana.goto("/");
  const done = ana.getByRole("button", { name: "Done", exact: true });
  await expect(ana.getByRole("heading", { name: "Call the insurance" })).toBeVisible();
  await expect(done).toBeInViewport({ ratio: 1 });
  await done.dblclick();
  await expect(ana.getByRole("status")).toContainText("Call the insurance: done, +15.");
  await expect(score(ana, "Ana")).toContainText("15");
  await expect(ana.getByText("1 done today")).toBeVisible();

  // Undo takes back exactly that.
  await ana.getByRole("button", { name: "Undo" }).click();
  await expect(score(ana, "Ana")).toHaveAccessibleName(/^0 points.*0 done today/);
  await expect(done).toBeVisible();
  await done.click();
  await expect(score(ana, "Ana")).toHaveAccessibleName(/^15 points.*1 done today/);
  await expect(ana.getByText("That’s everything")).toBeVisible();

  // A house task goes back and forth until they agree.
  await cleo.getByRole("link", { name: "Lists", exact: true }).click();
  await cleo.getByRole("button", { name: "Ours" }).click();
  await cleo.getByLabel("Add a task", { exact: true }).fill("Hoover the stairs");
  await cleo.getByRole("button", { name: "Add", exact: true }).click();
  await cleo.getByRole("link", { name: "Hoover the stairs" }).click();
  await cleo.getByRole("button", { name: "Tiny 2" }).click();
  await expect(cleo.getByText("You offered 2 points.")).toBeVisible();
  await refocus(ana);
  await ana.getByRole("link", { name: "Set points" }).click();
  await expect(ana.getByText("Cleo offers 2 points.")).toBeVisible();
  await ana.getByRole("button", { name: "Medium 5" }).click();
  await expect(ana.getByText("No prices need you.")).toBeVisible();
  await refocus(cleo);
  await cleo.getByRole("button", { name: "Agree 5" }).click();
  await expect(cleo.getByRole("status")).toContainText("Hoover the stairs: 5 points.");

  // Each sees the other's summary, and only their own history.
  await ana.goto("/");
  await score(ana, "Cleo").click();
  await expect(ana.getByRole("heading", { level: 1, name: "Cleo" })).toBeVisible();
  await expect(ana.getByRole("heading", { name: "Points history" })).toHaveCount(0);
  await ana.goBack();
  await score(ana, "Ana").click();
  await expect(ana.getByRole("heading", { name: "Points history" })).toBeVisible();
  await expect(ana.getByText("+15")).toHaveCount(2);
  await expect(ana.getByText("−15")).toHaveCount(1);
});

test("Not this one, Do first and Away mode", async ({ browser }) => {
  const people = await makeHouse({ up: ["Ana"], down: ["Cleo"] });
  const { page } = await openAs(browser, people.Ana!.subject);
  await page.goto("/lists");
  for (const title of ["One", "Two", "Three", "Four"]) {
    await page.getByLabel("Add a task", { exact: true }).fill(title);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("status")).toContainText(`Added: ${title}.`);
  }
  await page.goto("/");
  const main = page.locator("#main-task");
  await expect(main).toHaveText("One");
  // A nervous double tap finishes One, never Two.
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(main).toHaveText("Two");
  await page.getByRole("button", { name: "Done", exact: true }).click({ force: true, delay: 0 });
  await expect(score(page, "Ana")).toHaveAccessibleName(/1 done today/);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(main).toHaveText("One");
  // One main task and at most two more.
  await expect(page.getByRole("button", { name: /^Do first: / })).toHaveCount(2);
  await page.getByRole("button", { name: "Not this one" }).click();
  await expect(main).toHaveText("Two");
  await page.getByRole("button", { name: "Do first: Four" }).click();
  await expect(main).toHaveText("Four");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(main).toHaveText("Two");

  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByRole("button", { name: "I’m away" }).click();
  await expect(page.getByRole("button", { name: "I’m home" })).toBeVisible();
  await page.goto("/");
  await expect(page.getByText("waiting quietly until you are back")).toBeVisible();
  await expect(score(page, "Ana")).toHaveAccessibleName(/Away/);
});

test("the points grid changes when the other person agrees", async ({ browser }) => {
  const people = await makeHouse({ up: ["Ana"], down: ["Cleo"] });
  const [{ page: ana }, { page: cleo }] = await Promise.all([
    openAs(browser, people.Ana!.subject),
    openAs(browser, people.Cleo!.subject),
  ]);
  await ana.goto("/settings");
  await ana.getByLabel("New points for Big").fill("12");
  await ana.getByRole("button", { name: "Suggest" }).nth(2).click();
  await expect(ana.getByText("You suggested 12 points for Big.")).toBeVisible();
  await cleo.goto("/settings");
  await expect(cleo.getByText("Ana suggests 12 points for Big. It is 10 now.")).toBeVisible();
  await cleo.getByRole("button", { name: "Agree" }).click();
  await expect(cleo.getByText("Big: 12")).toBeVisible();
  await ana.goto("/");
  await expect(ana.getByText("Big tasks are now worth 12 points. It was 10.")).toBeVisible();
});

test("a lost connection changes nothing and says so", async ({ browser }) => {
  const people = await makeHouse({ up: ["Ana"], down: ["Cleo"] });
  const { page, context } = await openAs(browser, people.Ana!.subject);
  await page.goto("/lists");
  await context.setOffline(true);
  await page.getByLabel("Add a task", { exact: true }).fill("Offline task");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText("No connection");
  await expect(page.getByLabel("Add a task", { exact: true })).toHaveValue("Offline task");
  await context.setOffline(false);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText("Added: Offline task.");
});

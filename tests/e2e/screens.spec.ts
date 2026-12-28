// Every screen at 360 px, light and dark, with four residents and long words.
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { addDays, houseDay } from "@/server/time/house-day";
import { call, makeHouse, openAs } from "./helpers";

for (const colorScheme of ["light", "dark"] as const) {
  test(`every screen works at 360 px in ${colorScheme}`, async ({ browser }) => {
    const people = await makeHouse({ up: ["Ana", "Maximilienne-Alexandra"], down: ["Cleo", "Dev"] });
    const ana = await openAs(browser, people.Ana!.subject, {
      colorScheme,
      viewport: { width: 360, height: 740 },
      deviceScaleFactor: 2,
      reducedMotion: "reduce",
    });
    const cleo = await openAs(browser, people.Cleo!.subject);
    const add = async (body: object) =>
      (JSON.parse((await call(ana.context, "tasks", body)).text) as { id: string }).id;

    const main = await add({ title: "Call the insurance about the water damage in the cellar", scope: "PERSON", cantWait: true });
    await call(cleo.context, `tasks/${main}/price`, { effort: "BIG", dreaded: true });
    await add({ title: "Donaudampfschifffahrtselektrizitätenhauptbetriebswerk", scope: "HOUSE", repeat: { kind: "WEEKDAYS", weekdays: [1, 3, 5] } });
    const today = houseDay(new Date(), { timezone: "Europe/Paris", dayStartHour: 4 });
    await add({ title: "Water the plants", scope: "FLOOR", dueOn: addDays(today, 2) });
    const finished = await add({ title: "Empty the dishwasher", scope: "PERSON" });
    await call(ana.context, `tasks/${finished}/done`, { requestKey: crypto.randomUUID() });
    await call(cleo.context, "grid", { effort: "BIG", points: 12 });

    const { page } = ana;
    const screens: [string, string, (() => Promise<void>)?][] = [
      ["today", "/"],
      ["lists-mine", "/lists"],
      ["lists-theirs", "/lists", () => page.getByRole("button", { name: "Theirs" }).click()],
      ["lists-ours", "/lists", () => page.getByRole("button", { name: "Ours" }).click()],
      ["lists-groceries", "/lists", () => page.getByRole("button", { name: "Groceries" }).click()],
      [
        "add-task-options",
        "/lists",
        async () => {
          await page.getByRole("button", { name: "More options" }).click();
          await page.getByLabel("Repeat").selectOption("WEEKDAYS");
        },
      ],
      ["prices", "/prices"],
      ["task", `/tasks/${main}`],
      ["resident-me", `/residents/${people.Ana!.id}`],
      ["resident-other", `/residents/${people.Dev!.id}`],
      ["shop", "/shop"],
      ["play", "/play"],
      ["settings", "/settings"],
    ];
    for (const [name, path, prepare] of screens) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await prepare?.();
      await check(name);
    }
    await page.goto("/");
    await page.getByRole("button", { name: "Not this one" }).click();
    await expect(page.getByRole("status")).toContainText("moved to the back");
    await check("today-with-undo");
    await ana.context.clearCookies();
    await page.goto("/sign-in?problem=not-a-resident");
    await check("sign-in");

    async function check(name: string) {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: `test-results/screens/${name}-${colorScheme}.png`, fullPage: name !== "today" });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect.soft(overflow, `${name} scrolls sideways`).toBeLessThanOrEqual(0);
      const small = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>("a, button, select, input:not([type=checkbox]), textarea, label:has([type=checkbox])")]
          .map((el) => ({ el, box: el.getBoundingClientRect() }))
          .filter(({ box }) => box.width > 0 && (box.height < 43.5 || box.width < 40))
          .map(({ el, box }) => `${el.textContent || el.getAttribute("aria-label")} ${Math.round(box.width)}x${Math.round(box.height)}`),
      );
      expect.soft(small, `${name} has small targets`).toEqual([]);
      const axe = await new AxeBuilder({ page }).analyze();
      expect.soft(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`), `${name} accessibility`).toEqual([]);
    }
  });
}

test("the app can be installed", async ({ page, request }) => {
  await page.goto("/sign-in");
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  const manifest = (await (await request.get(href!)).json()) as { display: string; icons: { src: string }[] };
  expect(manifest.display).toBe("standalone");
  const touchIcon = await page.locator('link[rel="apple-touch-icon"]').getAttribute("href");
  for (const src of [...manifest.icons.map((i) => i.src), touchIcon!]) {
    const icon = await request.get(src);
    expect(icon.headers()["content-type"], src).toBe("image/png");
  }
});

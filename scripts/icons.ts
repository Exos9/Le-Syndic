// Draws the app icons from design/icon.svg. Run after changing it:
//   pnpm exec tsx scripts/icons.ts
import { readFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const svg = readFileSync("design/icon.svg", "utf8");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const draw = async (path: string, size: number, viewBox: string) => {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0;background:#ffd84d}svg{display:block}</style>${svg.replace('viewBox="0 0 512 512"', `viewBox="${viewBox}"`)}`);
  await page.screenshot({ path });
  await page.close();
};
// Ordinary icons are cropped close; the maskable one keeps a safe margin.
await draw("public/icon-192.png", 192, "56 66 400 400");
await draw("public/icon-512.png", 512, "56 66 400 400");
await draw("public/icon-maskable-512.png", 512, "0 10 512 512");
await draw("src/app/apple-icon.png", 180, "56 66 400 400");
await draw("src/app/icon.png", 64, "76 86 360 360");
await browser.close();

// Runs the whole app on this machine with a throwaway database and a stand-in
// for Authentik. Playwright starts it; `pnpm demo` starts it with sample people.
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createDb } from "@/server/db";
import { addResident, createHousehold } from "@/server/households";
import { createTask } from "@/server/tasks/tasks";
import { createTestDatabase } from "./database";
import { CLIENT, startIdentity } from "./identity";
import { STACK_FILE } from "./stack-file";

const demo = process.argv.includes("--demo");
const appPort = Number(process.env.APP_PORT ?? 3100);
const identityPort = appPort + 1;
const appUrl = `http://localhost:${appPort}`;

const database = await createTestDatabase(demo ? "le_syndic_demo" : "le_syndic_e2e");
const people = demo ? await sampleHouse(database.appUrl) : [];
const identity = await startIdentity(identityPort, appUrl, people);

mkdirSync("test-results", { recursive: true });
writeFileSync(STACK_FILE, JSON.stringify({ databaseUrl: database.appUrl }));

const env = {
  ...process.env,
  NODE_ENV: "production" as const,
  DATABASE_URL: database.appUrl,
  APP_URL: appUrl,
  OIDC_ISSUER: identity.issuer,
  OIDC_CLIENT_ID: CLIENT.id,
  OIDC_CLIENT_SECRET: CLIENT.secret,
  PORT: String(appPort),
};
const processes = [
  spawn("node_modules/.bin/next", ["start", "-p", String(appPort)], { env, stdio: "inherit" }),
  spawn("node_modules/.bin/tsx", ["src/worker/main.ts"], { env, stdio: "inherit" }),
];
if (demo) console.log(`\nOpen ${appUrl}. Stop with Ctrl+C; the sample data is deleted.\n`);

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  for (const child of processes) child.kill("SIGTERM");
  identity.close();
  rmSync(STACK_FILE, { force: true });
  await database.drop();
  process.exit();
}
for (const child of processes) child.on("exit", stop);
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

async function sampleHouse(url: string) {
  const db = createDb(url);
  const house = await createHousehold(db, "Sample house", ["Upstairs", "Downstairs"]);
  const add = (name: string, floor: number) =>
    addResident(db, { householdId: house.id, floorId: house.floors[floor]!.id, name, oidcSubject: name.toLowerCase(), founder: true });
  const [up, down] = [await add("Robin", 0), await add("Sacha", 1)];
  const ctx = { db, now: new Date() };
  const task = { notes: null, topic: null, dueOn: null, needsHome: true, cantWait: false, repeat: null };
  await createTask(ctx, up, { ...task, title: "Call the insurance", scope: "PERSON", needsHome: false });
  await createTask(ctx, up, { ...task, title: "Sort the laundry", scope: "PERSON" });
  await createTask(ctx, down, { ...task, title: "Walk the dog", scope: "PERSON", cantWait: true, repeat: { kind: "AFTER_DAYS", everyDays: 1 } });
  await createTask(ctx, down, { ...task, title: "Take the bins out", scope: "HOUSE", repeat: { kind: "WEEKDAYS", weekdays: [1, 4] } });
  await db.$disconnect();
  return [
    { label: "Robin, Upstairs", subject: "robin" },
    { label: "Sacha, Downstairs", subject: "sacha" },
    { label: "Someone who does not live here", subject: "stranger" },
  ];
}

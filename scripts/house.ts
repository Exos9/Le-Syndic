// Creates the house and approves residents. Run once per person:
//   pnpm house create "Le Syndic" "Upstairs" "Downstairs"
//   pnpm house add-resident --floor Upstairs --name Max --subject <Authentik subject> --founder
//   pnpm house list
import { parseArgs } from "node:util";
import { getDb } from "@/server/db";
import { addResident, createHousehold } from "@/server/households";

const db = getDb();

async function create([name, upstairs, downstairs]: string[]) {
  if (!name || !upstairs || !downstairs) throw new Error('Usage: pnpm house create "<name>" "<top floor>" "<bottom floor>"');
  if ((await db.household.count()) > 0) throw new Error("The house already exists.");
  await createHousehold(db, name, [upstairs, downstairs]);
  console.log(`Created ${name} with ${upstairs} and ${downstairs}.`);
}

async function resident(args: string[]) {
  const { values } = parseArgs({
    args,
    options: {
      floor: { type: "string" },
      name: { type: "string" },
      subject: { type: "string" },
      founder: { type: "boolean", default: false },
    },
  });
  const { floor: floorName, name, subject, founder } = values;
  if (!floorName || !name || !subject) throw new Error("Usage: pnpm house add-resident --floor <floor> --name <name> --subject <subject> [--founder]");
  const floor = await db.floor.findFirst({ where: { name: floorName } });
  if (!floor) throw new Error(`There is no floor called ${floorName}.`);
  await addResident(db, { householdId: floor.householdId, floorId: floor.id, name, oidcSubject: subject, founder });
  console.log(`${name} can now sign in, on ${floorName}.`);
}

async function list() {
  const players = await db.player.findMany({ include: { floor: true }, orderBy: { createdAt: "asc" } });
  for (const p of players) console.log(`${p.name}, ${p.floor.name}, ${p.status.toLowerCase()}, subject ${p.oidcSubject}`);
}

const [command, ...args] = process.argv.slice(2);
try {
  if (command === "create") await create(args);
  else if (command === "add-resident") await resident(args);
  else if (command === "list") await list();
  else throw new Error("Use: pnpm house create | add-resident | list");
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}

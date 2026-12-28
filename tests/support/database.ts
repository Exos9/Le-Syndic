// Gives each test run a new, migrated database and drops it afterwards.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import pg from "pg";

const ADMIN_URL = process.env.TEST_ADMIN_URL ?? "postgresql://postgres:postgres@localhost:5432/postgres";

export async function createTestDatabase(prefix = "le_syndic_test") {
  const suffix = randomBytes(4).toString("hex");
  const name = `${prefix}_${suffix}`;
  const role = `${prefix}_app_${suffix}`;
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);

  const owner = new URL(ADMIN_URL);
  owner.pathname = `/${name}`;
  const app = new URL(owner);
  app.username = role;
  app.password = randomBytes(12).toString("hex");

  const migrated = spawnSync("pnpm", ["exec", "tsx", "scripts/migrate.ts"], {
    env: { ...process.env, MIGRATE_DATABASE_URL: owner.href, DATABASE_URL: app.href, MIGRATE_QUIET: "1" },
    encoding: "utf8",
  });
  if (migrated.status !== 0) throw new Error(`migration failed: ${migrated.stderr}${migrated.stdout}`);

  return {
    appUrl: app.href,
    ownerUrl: owner.href,
    async drop() {
      await admin.query(`DROP DATABASE ${name} WITH (FORCE)`);
      await admin.query(`DROP ROLE ${role}`);
      await admin.end();
    },
  };
}

export default async function setup(project: { provide(key: "appUrl" | "ownerUrl", value: string): void }) {
  const database = await createTestDatabase();
  project.provide("appUrl", database.appUrl);
  project.provide("ownerUrl", database.ownerUrl);
  return () => database.drop();
}

declare module "vitest" {
  interface ProvidedContext {
    appUrl: string;
    ownerUrl: string;
  }
}

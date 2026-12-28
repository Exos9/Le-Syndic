// Applies migrations as the database owner, then gives the app's own login
// the rights it needs. That login cannot change or delete point entries.
import { spawnSync } from "node:child_process";
import pg from "pg";

const ownerUrl = process.env.MIGRATE_DATABASE_URL;
const appUrl = process.env.DATABASE_URL;
if (!ownerUrl || !appUrl) {
  console.error("Set MIGRATE_DATABASE_URL and DATABASE_URL.");
  process.exit(1);
}

const migrated = spawnSync("pnpm", ["exec", "prisma", "migrate", "deploy"], {
  stdio: process.env.MIGRATE_QUIET ? ["ignore", "ignore", "inherit"] : "inherit",
});
if (migrated.status !== 0) process.exit(migrated.status ?? 1);

const app = new URL(appUrl);
const role = decodeURIComponent(app.username);
const password = decodeURIComponent(app.password);
const database = decodeURIComponent(app.pathname.slice(1));

const client = new pg.Client({ connectionString: ownerUrl });
await client.connect();
try {
  const owner = (await client.query<{ u: string }>("SELECT current_user AS u")).rows[0]!.u;
  if (owner === role) {
    console.error("DATABASE_URL must use a different login from MIGRATE_DATABASE_URL.");
    process.exit(1);
  }
  const id = pg.escapeIdentifier(role);
  const secret = pg.escapeLiteral(password);
  await client.query("BEGIN");
  // Two migrations at once would otherwise race to create the role.
  await client.query("SELECT pg_advisory_xact_lock(727401)");
  const exists = await client.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [role]);
  await client.query(`${exists.rowCount ? "ALTER" : "CREATE"} ROLE ${id} LOGIN PASSWORD ${secret}`);
  await client.query(`GRANT CONNECT ON DATABASE ${pg.escapeIdentifier(database)} TO ${id}`);
  await client.query(`GRANT USAGE ON SCHEMA public TO ${id}`);
  await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${id}`);
  await client.query(`REVOKE UPDATE, DELETE, TRUNCATE ON "PointEntry" FROM ${id}`);
  await client.query(`REVOKE ALL ON "_prisma_migrations" FROM ${id}`);
  await client.query("COMMIT");
} finally {
  await client.end();
}
console.log("Database is up to date.");

import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // Migrations run as the database owner. The app itself uses DATABASE_URL.
  datasource: { url: process.env.MIGRATE_DATABASE_URL ?? "" },
});

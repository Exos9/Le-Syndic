import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "@/generated/prisma/client";

export type Db = PrismaClient;
export type Tx = Prisma.TransactionClient;

/** What every rule needs: the database and the current moment. Tests set both. */
export interface Ctx {
  db: Db;
  now: Date;
}

export function createDb(url: string): Db {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
}

/** Runs a transaction, and once more if the database broke a deadlock with it. */
export async function transact<T>(db: Db, work: (tx: Tx) => Promise<T>): Promise<T> {
  const options = { maxWait: 10_000, timeout: 10_000 };
  try {
    return await db.$transaction(work, options);
  } catch (error) {
    const deadlock = error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034";
    if (!deadlock) throw error;
    return db.$transaction(work, options);
  }
}

const store = globalThis as unknown as { leSyndicDb?: Db };

export function getDb(): Db {
  if (!store.leSyndicDb) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    store.leSyndicDb = createDb(url);
  }
  return store.leSyndicDb;
}

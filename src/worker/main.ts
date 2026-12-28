import { getDb } from "@/server/db";
import { sweep } from "./sweep";

const EVERY_MS = 60_000;
const db = getDb();
let stopping = false;
let wake: () => void = () => {};

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    stopping = true;
    wake();
  });
}

while (!stopping) {
  try {
    const done = await sweep({ db, now: new Date() });
    if (Object.values(done).some((n) => n > 0)) console.log("sweep", JSON.stringify(done));
  } catch (error) {
    // The next run picks up whatever this one missed.
    console.error("sweep failed", error);
  }
  if (stopping) break;
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, EVERY_MS);
    wake = () => {
      clearTimeout(timer);
      resolve();
    };
  });
}
await db.$disconnect();

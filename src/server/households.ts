import type { Db } from "./db";
import { STARTER_GRID } from "./pricing/grid";
import type { Effort } from "@/generated/prisma/client";

/** Creates the house with its two floors and the starter points grid. */
export function createHousehold(db: Db, name: string, floors: [upstairs: string, downstairs: string]) {
  return db.household.create({
    data: {
      name,
      floors: { create: floors.map((floor, position) => ({ name: floor, position })) },
      gridRules: {
        create: Object.entries(STARTER_GRID).map(([effort, points]) => ({ effort: effort as Effort, points })),
      },
    },
    include: { floors: { orderBy: { position: "asc" } } },
  });
}

/** An approved resident. Only their Authentik subject can sign in as them. */
export function addResident(
  db: Db,
  input: { householdId: string; floorId: string; name: string; oidcSubject: string; founder: boolean },
) {
  return db.player.create({ data: { ...input, status: "ACTIVE" }, include: { household: true } });
}

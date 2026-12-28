import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { AppStateProvider } from "@/components/app-state";
import { Shell } from "@/components/shell";
import { currentActor, currentCtx } from "@/server/http";
import { buildState } from "@/server/views/state";

/** Signed-in residents only. The first screen arrives with its data. */
export default async function HouseLayout({ children }: { children: ReactNode }) {
  const actor = await currentActor();
  if (!actor) redirect("/sign-in");
  return (
    <AppStateProvider initial={await buildState(currentCtx(), actor)}>
      <Shell>{children}</Shell>
    </AppStateProvider>
  );
}

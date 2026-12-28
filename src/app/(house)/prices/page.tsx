"use client";

import { useApp, useHouse } from "@/components/app-state";
import { PriceChooser } from "@/components/price";
import { Screen } from "@/components/shell";
import { useTaskFacts } from "@/components/tasks";
import { lineOfDay, t } from "@/lib/text";

export default function Prices() {
  const { state } = useApp();
  const { nameOf } = useHouse();
  const factsOf = useTaskFacts();
  const tasks = state.toPrice.map((id) => state.tasks.find((task) => task.id === id)!);
  return (
    <Screen title={t("price.title")} back="/" line={lineOfDay("lists", state.day)}>
      {tasks.length === 0 && <p className="empty">{t("price.none")}</p>}
      <ul className="rows">
        {tasks.map((task) => (
          <li key={task.id} className="price-item">
            <h2>{task.title}</h2>
            <p className="dim">
              {[task.scope === "PERSON" && t("price.for", { name: nameOf(task.ownerId) }), factsOf(task)].filter(Boolean).join(" · ")}
            </p>
            {task.notes && <p className="notes">{task.notes}</p>}
            <PriceChooser task={task} />
          </li>
        ))}
      </ul>
    </Screen>
  );
}

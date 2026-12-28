"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useApp, useHouse } from "@/components/app-state";
import { Screen } from "@/components/shell";
import { PointsLabel, useTaskFacts } from "@/components/tasks";
import { api } from "@/lib/api";
import { formatDay, t } from "@/lib/text";
import type { HistoryEntry } from "@/server/views/state";

/** Read-only. Only your own summary has a points history. */
export default function Resident() {
  const { id } = useParams<{ id: string }>();
  const { state } = useApp();
  const { byId } = useHouse();
  const factsOf = useTaskFacts();
  const resident = byId(id);
  if (!resident) {
    return (
      <Screen title={t("house.label")} back="/">
        <p className="empty">{t("errors.not_found")}</p>
      </Screen>
    );
  }
  const open = state.tasks.filter((task) => task.ownerId === id && !task.done);
  return (
    <Screen title={resident.name} back="/">
      <p className="dim">
        {resident.floor.name}
        {resident.away &&
          ` · ${resident.awayUntil ? t("house.awayUntil", { date: formatDay(resident.awayUntil) }) : t("house.away")}`}
      </p>
      <dl className={`figures figures-${resident.colour}`}>
        <div>
          <dt>{t("resident.balance")}</dt>
          <dd>{resident.balance}</dd>
        </div>
        <div>
          <dt>{t("resident.doneToday")}</dt>
          <dd>{resident.doneToday}</dd>
        </div>
        <div>
          <dt>{t("resident.lifetime")}</dt>
          <dd>{resident.lifetime}</dd>
        </div>
      </dl>
      <p className="dim">{t("resident.lifetimeHint")}</p>

      <h2>{t("resident.open")}</h2>
      {open.length === 0 ? (
        <p className="empty">{t("lists.empty")}</p>
      ) : (
        <ul className="rows">
          {open.map((task) => (
            <li key={task.id} className="row">
              <span className="row-text">
                <span>{task.title}</span>
                {factsOf(task) && <small>{factsOf(task)}</small>}
              </span>
              <PointsLabel task={task} />
            </li>
          ))}
        </ul>
      )}
      {id === state.me.id && <History />}
    </Screen>
  );
}

function History() {
  const { state } = useApp();
  const [entries, setEntries] = useState<HistoryEntry[]>();
  useEffect(() => {
    let current = true;
    api<HistoryEntry[]>("history", { method: "GET" })
      .then((loaded) => current && setEntries(loaded))
      .catch(() => {});
    return () => {
      current = false;
    };
    // Loaded again whenever the house changes, which includes every payment.
  }, [state]);
  return (
    <>
      <h2>{t("resident.history")}</h2>
      {entries?.length === 0 && <p className="empty">{t("resident.historyEmpty")}</p>}
      <ul className="rows">
        {entries?.map((entry) => (
          <li key={entry.id} className="row">
            <span className="row-text">
              <span>{entry.reason}</span>
              <small>
                {t(`resident.${entry.kind}`)} · {formatDay(entry.day)}
              </small>
            </span>
            <span className="points">{entry.amount > 0 ? `+${entry.amount}` : `−${-entry.amount}`}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

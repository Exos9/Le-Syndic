"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useApp, useHouse } from "@/components/app-state";
import { House } from "@/components/house";
import { SettingsLink } from "@/components/shell";
import { PointsLabel, useFinish, useTaskFacts } from "@/components/tasks";
import { api } from "@/lib/api";
import { lineOfDay, points, t } from "@/lib/text";
import type { TaskView } from "@/server/views/state";

/**
 * True for a moment after the main task changes, so that the second half of a
 * double tap on Done cannot finish the task that takes its place.
 */
function useJustChanged(id: string | undefined): boolean {
  const [settled, setSettled] = useState(id);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(id), 700);
    return () => clearTimeout(timer);
  }, [id]);
  return settled !== id;
}

export default function Today() {
  const { state, act, busy } = useApp();
  const { me } = useHouse();
  const finish = useFinish();
  const factsOf = useTaskFacts();
  const [main, ...rest] = state.today.map((id) => state.tasks.find((task) => task.id === id)!);
  const next = rest.slice(0, 2);

  const justChanged = useJustChanged(main?.id);

  const move = (task: TaskView, to: "first" | "later") =>
    act({
      run: () => api<{ previous: number | null }>(`tasks/${task.id}/${to}`),
      say: () => t(to === "first" ? "notice.movedFirst" : "notice.moved", { title: task.title }),
      undo: ({ previous }) => api(`tasks/${task.id}/place`, { body: { position: previous } }),
    });

  return (
    <>
      <header className="sky">
        <div className="wrap">
          <div className="bar-row">
            <h1>{t("app.name")}</h1>
            <SettingsLink />
          </div>
          <House />
        </div>
      </header>
      <main className="wrap">
        <p className="syndic">{lineOfDay(main ? "today" : "allDone", state.day)}</p>

        {main ? (
          <section className="hero" aria-labelledby="main-task">
            <p className="dim">{t("today.kicker")}</p>
            <h2 id="main-task">
              <Link href={`/tasks/${main.id}`}>{main.title}</Link>
            </h2>
            <p>
              <PointsLabel task={main} long />
              {factsOf(main) && <span className="dim"> · {factsOf(main)}</span>}
            </p>
            <button type="button" className="go big" disabled={busy || justChanged} onClick={() => finish(main)}>
              {t("today.done")}
            </button>
            <button type="button" className="quiet" disabled={busy || rest.length === 0} onClick={() => move(main, "later")}>
              {t("today.later")}
            </button>
          </section>
        ) : (
          <section className="hero">
            <h2>{t("today.emptyTitle")}</h2>
            <p>{t(me.away ? "today.emptyAway" : "today.emptyText")}</p>
          </section>
        )}

        {next.length > 0 && (
          <section aria-labelledby="after">
            <h2 id="after">{t("today.after")}</h2>
            <ul className="rows">
              {next.map((task) => (
                <li key={task.id} className="row">
                  <Link className="row-text row-link" href={`/tasks/${task.id}`}>
                    <span>{task.title}</span>
                    {factsOf(task) && <small>{factsOf(task)}</small>}
                  </Link>
                  <PointsLabel task={task} />
                  <button type="button" disabled={busy} aria-label={t("today.firstLabel", { title: task.title })} onClick={() => move(task, "first")}>
                    {t("today.first")}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {state.toPrice.length > 0 && (
          <section className="prompt">
            <p>{t("today.prices", { count: state.toPrice.length })}</p>
            <Link className="button" href="/prices">
              {t("today.setPoints")}
            </Link>
          </section>
        )}

        {state.gridNews.map((change) => (
          <p key={change.id} className="dim news">
            {t("today.gridNews", {
              effort: t(`effort.${change.effort}`),
              points: points(change.newPoints),
              old: change.oldPoints,
            })}
          </p>
        ))}
      </main>
    </>
  );
}

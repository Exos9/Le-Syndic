"use client";

import Link from "next/link";
import { useCallback, useRef } from "react";
import { api } from "@/lib/api";
import { formatDay, points, sayLine, t, weekdayName } from "@/lib/text";
import type { TaskView } from "@/server/views/state";
import { useApp, useHouse } from "./app-state";

/** Finishing, with one key per tap series so a retry never pays twice. */
export function useFinish() {
  const { act } = useApp();
  const keys = useRef(new Map<string, string>());
  return useCallback(
    (task: TaskView) => {
      const requestKey = keys.current.get(task.id) ?? crypto.randomUUID();
      keys.current.set(task.id, requestKey);
      return act({
        run: async () => {
          const result = await api<{ points: number | null }>(`tasks/${task.id}/done`, { body: { requestKey } });
          keys.current.delete(task.id);
          return result;
        },
        say: (result) =>
          result.points === null
            ? sayLine("taskDoneUnpriced", { title: task.title })
            : sayLine("taskDone", { title: task.title, points: result.points }),
        undo: () => api(`tasks/${task.id}/undo-done`),
      });
    },
    [act],
  );
}

export function repeatText(repeat: TaskView["repeat"]): string | null {
  if (!repeat) return null;
  if (repeat.kind === "AFTER_DAYS") return t("repeat.summaryAfter", { count: repeat.everyDays });
  if (repeat.weekdays.length === 7) return t("repeat.summaryDaily");
  return t("repeat.summaryDays", { days: repeat.weekdays.map((d) => weekdayName(d)).join(", ") });
}

/** Plain facts about a task. A date that has passed is simply left out. */
export function useTaskFacts() {
  const { state } = useApp();
  const { floorName } = useHouse();
  return (task: TaskView): string => {
    const facts = [
      task.scope !== "PERSON" && t(`task.scope${task.scope}`, { floor: floorName(task) }),
      task.cantWait && t("task.cantWait"),
      task.dueOn === state.day && t("task.dueToday"),
      task.dueOn && task.dueOn > state.day && t("task.due", { date: formatDay(task.dueOn) }),
      repeatText(task.repeat),
    ];
    return facts.filter(Boolean).join(" · ");
  };
}

export function PointsLabel({ task, long = false }: { task: TaskView; long?: boolean }) {
  if (task.points === null) return <span className="dim points-none">{t("task.pointsToCome")}</span>;
  return (
    <span className="points">
      {long ? points(task.points) : <span aria-label={points(task.points)}>{task.points}</span>}
    </span>
  );
}

export function TaskRow({ task }: { task: TaskView }) {
  const { act, busy } = useApp();
  const { nameOf } = useHouse();
  const finish = useFinish();
  const facts = useTaskFacts()(task);

  if (task.done) {
    return (
      <li className="row">
        <span className="row-text">
          <span className="finished">{task.title}</span>
          <small>{t("task.finishedBy", { name: nameOf(task.finished?.byId ?? null) })}</small>
        </span>
        <PointsLabel task={task} />
        {task.finished?.undoUntil && (
          <button
            type="button"
            disabled={busy}
            onClick={() => act({ run: () => api(`tasks/${task.id}/undo-done`), say: () => t("notice.undone") })}
          >
            {t("common.undo")}
          </button>
        )}
      </li>
    );
  }
  return (
    <li className="row">
      {task.can.finish && (
        <button
          type="button"
          className="check"
          disabled={busy}
          aria-label={t("task.finish", { title: task.title })}
          onClick={() => finish(task)}
        />
      )}
      <Link className="row-text row-link" href={`/tasks/${task.id}`}>
        <span>{task.title}</span>
        {facts && <small>{facts}</small>}
      </Link>
      <PointsLabel task={task} />
    </li>
  );
}

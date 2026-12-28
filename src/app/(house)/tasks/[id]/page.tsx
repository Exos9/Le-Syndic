"use client";

import { useParams, useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useApp, useHouse } from "@/components/app-state";
import { PriceChooser } from "@/components/price";
import { Screen } from "@/components/shell";
import { TaskOptions, toDetails, valuesOf } from "@/components/task-form";
import { PointsLabel, useFinish, useTaskFacts } from "@/components/tasks";
import { api } from "@/lib/api";
import { t } from "@/lib/text";
import type { TaskView } from "@/server/views/state";

export default function TaskPage() {
  const { id } = useParams<{ id: string }>();
  const { state } = useApp();
  const task = state.tasks.find((item) => item.id === id && !item.done);
  if (!task) {
    return (
      <Screen title={t("lists.title")} back="/lists">
        <p className="empty">{t("detail.notFound")}</p>
      </Screen>
    );
  }
  return <TaskDetail key={task.id} task={task} />;
}

function TaskDetail({ task }: { task: TaskView }) {
  const router = useRouter();
  const { act, busy } = useApp();
  const { nameOf } = useHouse();
  const finish = useFinish();
  const facts = useTaskFacts()(task);
  const [values, setValues] = useState(() => valuesOf(task));

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const before = toDetails(valuesOf(task));
    await act({
      run: () => api(`tasks/${task.id}/edit`, { body: toDetails(values) }),
      say: () => t("notice.saved"),
      undo: async () => {
        await api(`tasks/${task.id}/edit`, { body: before });
        setValues(valuesOf(task));
      },
    });
  };

  return (
    <Screen title={task.title} back="/lists">
      {facts && <p className="dim">{facts}</p>}

      {task.can.finish && (
        <button
          type="button"
          className="go big"
          disabled={busy}
          onClick={async () => {
            if (await finish(task)) router.push("/");
          }}
        >
          {t("today.done")}
        </button>
      )}

      <h2>{t("detail.price")}</h2>
      {task.can.price ? <PriceChooser task={task} /> : <PointsLabel task={task} long />}
      {task.can.reopenPrice && (
        <div className="reopen">
          <p className="dim">{t("price.reopenHint")}</p>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              act({ run: () => api(`tasks/${task.id}/reopen-price`), say: () => t("notice.reopened", { title: task.title }) })
            }
          >
            {t("price.reopen")}
          </button>
        </div>
      )}

      {task.can.edit ? (
        <>
          <form className="edit" onSubmit={save}>
            <label className="field">
              <span>{t("form.title")}</span>
              <input
                type="text"
                required
                maxLength={120}
                autoComplete="off"
                value={values.title}
                onChange={(e) => setValues({ ...values, title: e.target.value })}
              />
            </label>
            <TaskOptions values={values} onChange={setValues} />
            <button className="go" disabled={busy}>
              {t("common.save")}
            </button>
          </form>
          <button
            type="button"
            className="quiet"
            disabled={busy}
            onClick={async () => {
              const removed = await act({
                run: () => api(`tasks/${task.id}/archive`),
                say: () => t("notice.removed", { title: task.title }),
                undo: () => api(`tasks/${task.id}/restore`),
              });
              if (removed) router.push("/lists");
            }}
          >
            {t(task.repeat ? "detail.removeRepeat" : "detail.remove")}
          </button>
        </>
      ) : (
        <>
          {task.notes && <p className="notes">{task.notes}</p>}
          <p className="dim">{t("detail.readOnly", { name: nameOf(task.ownerId) })}</p>
        </>
      )}
    </Screen>
  );
}

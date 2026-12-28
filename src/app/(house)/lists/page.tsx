"use client";

import { useState, type FormEvent } from "react";
import { useApp, useHouse } from "@/components/app-state";
import { Screen } from "@/components/shell";
import { EMPTY, TaskOptions, toDetails } from "@/components/task-form";
import { TaskRow } from "@/components/tasks";
import { api } from "@/lib/api";
import { lineOfDay, t } from "@/lib/text";
import type { TaskView } from "@/server/views/state";

type Whose = "mine" | "theirs" | "ours";

function Segments<T extends string>({ label, options, value, onChange }: { label: string; options: readonly T[]; value: T; onChange: (value: T) => void }) {
  return (
    <div className="segments" role="group" aria-label={label}>
      {options.map((option) => (
        <button key={option} type="button" aria-pressed={option === value} onClick={() => onChange(option)}>
          {t(`lists.${option}`)}
        </button>
      ))}
    </div>
  );
}

export default function Lists() {
  const { state } = useApp();
  const { others } = useHouse();
  const [kind, setKind] = useState<"tasks" | "groceries">("tasks");
  const [whose, setWhose] = useState<Whose>("mine");
  const [picked, setPicked] = useState<string>();
  const person = others.find((r) => r.id === picked) ?? others[0];

  return (
    <Screen title={t("lists.title")} line={lineOfDay("lists", state.day)}>
      <Segments label={t("lists.kind")} options={["tasks", "groceries"]} value={kind} onChange={setKind} />
      {kind === "groceries" ? (
        <p className="empty">{t("lists.groceriesSoon")}</p>
      ) : (
        <>
          <Segments label={t("lists.whose")} options={["mine", "theirs", "ours"]} value={whose} onChange={setWhose} />
          {whose === "theirs" && others.length > 1 && (
            <div className="choices people" role="group" aria-label={t("lists.person")}>
              {others.map((r) => (
                <button key={r.id} type="button" aria-pressed={r.id === person?.id} onClick={() => setPicked(r.id)}>
                  {r.name}
                </button>
              ))}
            </div>
          )}
          {whose === "mine" && <TaskList key="mine" label={t("lists.addTask")} hint={t("lists.mineHint")} target={{ scope: "PERSON" }} />}
          {whose === "theirs" && person && (
            <TaskList
              key={person.id}
              label={t("lists.addFor", { name: person.name })}
              hint={t("lists.theirsHint", { name: person.name })}
              target={{ scope: "PERSON", ownerId: person.id }}
            />
          )}
          {whose === "ours" && <Ours />}
        </>
      )}
    </Screen>
  );
}

function Ours() {
  const { state } = useApp();
  const { me } = useHouse();
  if (!state.me.canUseFloorScope) {
    return <TaskList label={t("lists.addTask")} hint={t("lists.oursHint")} target={{ scope: "HOUSE" }} />;
  }
  return (
    <>
      <h2>{t("lists.myFloor")}</h2>
      <TaskList label={t("lists.addFloor", { floor: me.floor.name })} hint={t("lists.oursHint")} target={{ scope: "FLOOR" }} />
      <h2>{t("lists.house")}</h2>
      <TaskList label={t("lists.addHouse")} target={{ scope: "HOUSE" }} />
    </>
  );
}

function TaskList({ label, hint, target }: { label: string; hint?: string; target: { scope: TaskView["scope"]; ownerId?: string } }) {
  const { state } = useApp();
  const ownerId = target.scope === "PERSON" ? (target.ownerId ?? state.me.id) : null;
  const tasks = state.tasks.filter((task) => task.scope === target.scope && task.ownerId === ownerId);
  const open = tasks.filter((task) => !task.done);
  const done = tasks.filter((task) => task.done);
  return (
    <>
      <AddTask label={label} target={target} />
      {hint && <p className="dim">{hint}</p>}
      {open.length === 0 ? (
        <p className="empty">{t("lists.empty")}</p>
      ) : (
        <ul className="rows">
          {open.map((task) => (
            <TaskRow key={task.id} task={task} />
          ))}
        </ul>
      )}
      {done.length > 0 && (
        <>
          <h2 className="minor">{t("lists.doneToday")}</h2>
          <ul className="rows">
            {done.map((task) => (
              <TaskRow key={task.id} task={task} />
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function AddTask({ label, target }: { label: string; target: { scope: TaskView["scope"]; ownerId?: string } }) {
  const { act } = useApp();
  const [values, setValues] = useState(EMPTY);
  const [more, setMore] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!values.title.trim()) return;
    // Cleared at once, so the next task can be typed while this one saves.
    setValues(EMPTY);
    setMore(false);
    const added = await act({
      run: () => api<{ id: string }>("tasks", { body: { ...toDetails(values), ...target } }),
      say: () => t("notice.added", { title: values.title.trim() }),
      undo: ({ id }) => api(`tasks/${id}/archive`),
    });
    if (!added) setValues((typed) => (typed.title ? typed : values));
  };

  return (
    <form className="add" onSubmit={submit}>
      <div className="add-row">
        <input
          type="text"
          aria-label={label}
          placeholder={label}
          maxLength={120}
          autoComplete="off"
          enterKeyHint="done"
          value={values.title}
          onChange={(e) => setValues({ ...values, title: e.target.value })}
        />
        <button className="go">{t("common.add")}</button>
      </div>
      <button type="button" className="quiet more" aria-expanded={more} onClick={() => setMore(!more)}>
        {t("lists.more")}
      </button>
      {more && <TaskOptions values={values} onChange={setValues} />}
    </form>
  );
}

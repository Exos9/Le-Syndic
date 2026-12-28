"use client";

import { useId } from "react";
import { t, weekdayName } from "@/lib/text";
import type { TaskView } from "@/server/views/state";

export interface FormValues {
  title: string;
  notes: string;
  topic: string;
  dueOn: string;
  needsHome: boolean;
  cantWait: boolean;
  repeat: "none" | "WEEKDAYS" | "AFTER_DAYS";
  weekdays: number[];
  everyDays: string;
}

export const EMPTY: FormValues = {
  title: "",
  notes: "",
  topic: "",
  dueOn: "",
  needsHome: true,
  cantWait: false,
  repeat: "none",
  weekdays: [],
  everyDays: "7",
};

export function valuesOf(task: TaskView): FormValues {
  return {
    title: task.title,
    notes: task.notes ?? "",
    topic: task.topic ?? "",
    dueOn: task.dueOn ?? "",
    needsHome: task.needsHome,
    cantWait: task.cantWait,
    repeat: task.repeat?.kind ?? "none",
    weekdays: task.repeat?.kind === "WEEKDAYS" ? task.repeat.weekdays : [],
    everyDays: task.repeat?.kind === "AFTER_DAYS" ? String(task.repeat.everyDays) : EMPTY.everyDays,
  };
}

/** What the API expects. */
export function toDetails(v: FormValues) {
  return {
    title: v.title,
    notes: v.notes || null,
    topic: v.topic || null,
    dueOn: v.dueOn || null,
    needsHome: v.needsHome,
    cantWait: v.cantWait,
    repeat:
      v.repeat === "WEEKDAYS"
        ? { kind: v.repeat, weekdays: v.weekdays }
        : v.repeat === "AFTER_DAYS"
          ? { kind: v.repeat, everyDays: Number(v.everyDays) }
          : null,
  };
}

const WEEK = [1, 2, 3, 4, 5, 6, 7];

/** Everything but the title. All of it is optional. */
export function TaskOptions({ values, onChange }: { values: FormValues; onChange: (values: FormValues) => void }) {
  const id = useId();
  const set = (change: Partial<FormValues>) => onChange({ ...values, ...change });
  return (
    <div className="options">
      <label className="field">
        <span>{t("form.notes")}</span>
        <textarea rows={2} maxLength={2000} value={values.notes} onChange={(e) => set({ notes: e.target.value })} />
      </label>
      <label className="field">
        <span>{t("form.dueOn")}</span>
        <input type="date" value={values.dueOn} onChange={(e) => set({ dueOn: e.target.value })} />
      </label>
      <label className="field">
        <span>{t("form.topic")}</span>
        <input type="text" maxLength={60} autoComplete="off" value={values.topic} onChange={(e) => set({ topic: e.target.value })} />
      </label>
      <label className="field">
        <span>{t("repeat.label")}</span>
        <select value={values.repeat} onChange={(e) => set({ repeat: e.target.value as FormValues["repeat"] })}>
          <option value="none">{t("repeat.none")}</option>
          <option value="WEEKDAYS">{t("repeat.WEEKDAYS")}</option>
          <option value="AFTER_DAYS">{t("repeat.AFTER_DAYS")}</option>
        </select>
      </label>
      {values.repeat === "WEEKDAYS" && (
        <fieldset className="days">
          <legend>{t("repeat.days")}</legend>
          {WEEK.map((day) => (
            <label key={day}>
              <input
                type="checkbox"
                checked={values.weekdays.includes(day)}
                // The browser asks for at least one day.
                required={values.weekdays.length === 0 && day === 1}
                aria-label={weekdayName(day, "long")}
                onChange={(e) => {
                  set({ weekdays: e.target.checked ? [...values.weekdays, day].sort() : values.weekdays.filter((d) => d !== day) });
                }}
              />
              <span aria-hidden="true">{weekdayName(day)}</span>
            </label>
          ))}
        </fieldset>
      )}
      {values.repeat === "AFTER_DAYS" && (
        <label className="field">
          <span>{t("repeat.every")}</span>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={365}
            required
            value={values.everyDays}
            onChange={(e) => set({ everyDays: e.target.value })}
          />
        </label>
      )}
      <label className="tick">
        <input type="checkbox" checked={values.needsHome} aria-describedby={`${id}-home`} onChange={(e) => set({ needsHome: e.target.checked })} />
        <span>
          {t("form.needsHome")}
          <small id={`${id}-home`}>{t("form.needsHomeHint")}</small>
        </span>
      </label>
      <label className="tick">
        <input type="checkbox" checked={values.cantWait} aria-describedby={`${id}-wait`} onChange={(e) => set({ cantWait: e.target.checked })} />
        <span>
          {t("form.cantWait")}
          <small id={`${id}-wait`}>{t("form.cantWaitHint")}</small>
        </span>
      </label>
    </div>
  );
}

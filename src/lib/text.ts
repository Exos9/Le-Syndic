import messages from "@messages/en.json";
import { SYNDIC, type Lines, type SyndicEvent } from "@/content/syndic.en";

export const LOCALE = "en-GB";
type Values = Record<string, string | number>;

function fill(text: string, values: Values): string {
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => String(values[name] ?? whole));
}

function find(key: string): string | undefined {
  const found = key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], messages);
  return typeof found === "string" ? found : undefined;
}

const plurals = new Intl.PluralRules(LOCALE);

/** Looks up interface text. With a `count`, picks the key's _one or _other form. */
export function t(key: string, values: Values = {}): string {
  const plural = typeof values.count === "number" ? find(`${key}_${plurals.select(values.count)}`) : undefined;
  const text = plural ?? find(key);
  if (text === undefined) throw new Error(`Missing text: ${key}`);
  return fill(text, values);
}

export const points = (count: number) => t("task.points", { count });

/** The line for a whole day. The next day's is always a different one. */
export function lineOfDay(event: SyndicEvent, day: string): string {
  const { jokes }: Lines = SYNDIC[event];
  return jokes[Math.floor(Date.parse(day) / 86_400_000) % jokes.length]!;
}

/** A line for something that just happened, never the same one twice in a row. */
export function sayLine(event: SyndicEvent, values: Values): string {
  const { fact, jokes }: Lines = SYNDIC[event];
  const key = `syndic:${event}`;
  let last = -1;
  try {
    last = Number(localStorage.getItem(key) ?? -1);
  } catch {}
  let next = Math.floor(Math.random() * jokes.length);
  if (next === last) next = (next + 1) % jokes.length;
  try {
    localStorage.setItem(key, String(next));
  } catch {}
  return [fact && fill(fact, values), jokes[next]].filter(Boolean).join(" ");
}

export function formatDay(day: string): string {
  return new Intl.DateTimeFormat(LOCALE, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(`${day}T00:00:00Z`),
  );
}

export function weekdayName(isoWeekday: number, style: "short" | "long" = "short"): string {
  // 4 January 2027 was a Monday.
  return new Intl.DateTimeFormat(LOCALE, { weekday: style, timeZone: "UTC" }).format(new Date(Date.UTC(2027, 0, 3 + isoWeekday)));
}

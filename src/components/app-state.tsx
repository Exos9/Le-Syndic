"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, ApiError } from "@/lib/api";
import { t } from "@/lib/text";
import type { AppState, ResidentView, TaskView } from "@/server/views/state";

interface Notice {
  text: string;
  undo?: () => Promise<unknown>;
  brief?: boolean;
}

interface Action<T> {
  run: () => Promise<T>;
  say?: (result: T) => string;
  undo?: (result: T) => Promise<unknown>;
}

interface AppContext {
  state: AppState;
  busy: boolean;
  notice: Notice | null;
  /** Runs one change, shows what happened and offers Undo. Resolves to whether it worked. */
  act: <T>(action: Action<T>) => Promise<boolean>;
  dismiss: () => void;
}

const Context = createContext<AppContext | null>(null);
const REFRESH_MS = 60_000;
const BRIEF_MS = 6_000;

export function AppStateProvider({ initial, children }: { initial: AppState; children: ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const waiting = useRef(0);
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    const request = ++latest.current;
    try {
      const fresh = await api<AppState>("state", { method: "GET" });
      // An older answer must not replace a newer one.
      if (request === latest.current) setState(fresh);
    } catch (error) {
      if (error instanceof ApiError && error.code === "not_signed_in") router.replace("/sign-in");
    }
  }, [router]);

  useEffect(() => {
    const whenVisible = () => {
      if (document.visibilityState === "visible" && waiting.current === 0) void refresh();
    };
    const timer = setInterval(whenVisible, REFRESH_MS);
    document.addEventListener("visibilitychange", whenVisible);
    window.addEventListener("focus", whenVisible);
    window.addEventListener("online", whenVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", whenVisible);
      window.removeEventListener("focus", whenVisible);
      window.removeEventListener("online", whenVisible);
    };
  }, [refresh]);

  useEffect(() => {
    document.documentElement.dataset.theme = state.me.theme;
  }, [state.me.theme]);

  // Something to undo, or a problem, stays until it is closed. "Saved" need not.
  useEffect(() => {
    if (!notice?.brief) return;
    const timer = setTimeout(() => setNotice((current) => (current === notice ? null : current)), BRIEF_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  const act = useCallback(
    <T,>({ run, say, undo }: Action<T>): Promise<boolean> => {
      const work = async () => {
        let worked = false;
        try {
          const result = await run();
          setNotice(say ? { text: say(result), undo: undo && (() => undo(result)), brief: !undo } : null);
          worked = true;
        } catch (error) {
          const code = error instanceof ApiError ? error.code : "unexpected";
          setNotice({ text: code === "offline" ? t("common.offline") : t(`errors.${code}`) });
        }
        await refresh();
        if (--waiting.current === 0) setBusy(false);
        return worked;
      };
      waiting.current++;
      setBusy(true);
      // One change at a time, in the order they were made.
      const result = queue.current.then(work);
      queue.current = result;
      return result;
    },
    [refresh],
  );

  const dismiss = useCallback(() => setNotice(null), []);
  const value = useMemo(() => ({ state, busy, notice, act, dismiss }), [state, busy, notice, act, dismiss]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useApp() {
  const app = useContext(Context);
  if (!app) throw new Error("useApp needs AppStateProvider");
  return app;
}

/** Lookups that several screens need. */
export function useHouse() {
  const { state } = useApp();
  return useMemo(() => {
    const residents = state.floors.flatMap((floor, index) => floor.residents.map((r) => ({ ...r, floor, colour: index })));
    const byId = (id: string) => residents.find((r) => r.id === id);
    return {
      residents,
      me: byId(state.me.id)!,
      others: residents.filter((r) => r.id !== state.me.id),
      byId,
      nameOf: (id: string | null) => (id && byId(id)?.name) || "",
      floorName: (task: TaskView) => (task.scope === "FLOOR" ? byId(state.me.id)!.floor.name : ""),
    };
  }, [state]);
}

export type HouseResident = ResidentView & { colour: number };

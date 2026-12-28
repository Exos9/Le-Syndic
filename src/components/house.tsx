"use client";

import Link from "next/link";
import { formatDay, t } from "@/lib/text";
import { useApp } from "./app-state";

const WINDOWS = [0, 1, 2, 3];

/** The scoreboard: two floors, residents side by side, never a floor total. */
export function House() {
  const { state } = useApp();
  return (
    <section className="house" aria-label={t("house.label")}>
      <svg className="roof" viewBox="0 0 440 58" preserveAspectRatio="none" aria-hidden="true">
        <path d="M330 6h34v40h-34z" fill="#8f2413" />
        <path d="M0 58 56 12h328l56 46z" fill="#cf3a20" />
        <path d="M220 12h164l56 46H220z" fill="#b22f18" />
      </svg>
      {state.floors.map((floor, index) => (
        <div key={floor.id} className={`floor floor-${index} ${floor.residents.length > 1 ? "shared" : ""}`}>
          {floor.residents.map((r) => {
            const status = r.away
              ? r.awayUntil
                ? t("house.awayUntil", { date: formatDay(r.awayUntil) })
                : t("house.away")
              : t("house.done", { count: r.doneToday });
            return (
              <Link key={r.id} className="flat" href={`/residents/${r.id}`}>
                <span className="flat-text">
                  <span className="score">
                    {r.balance}
                    <span className="sr-only"> {t("house.pointsWord", { count: r.balance })} </span>
                  </span>
                  <span className="flat-name">
                    {r.name}{" "}
                    {r.id === state.me.id && <span className="you">{t("house.you")}</span>}
                  </span>
                  <small>{status}</small>
                </span>
                <span className="windows" aria-hidden="true">
                  {WINDOWS.map((i) => (
                    <i key={i} className={!r.away && i < r.doneToday ? "lit" : ""} />
                  ))}
                </span>
              </Link>
            );
          })}
        </div>
      ))}
    </section>
  );
}

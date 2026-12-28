"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { points, t } from "@/lib/text";
import type { TaskView } from "@/server/views/state";
import { useApp, useHouse } from "./app-state";

const EFFORTS = ["TINY", "MEDIUM", "BIG"] as const;

/** Sets a price, or answers the offer on the table. */
export function PriceChooser({ task }: { task: TaskView }) {
  const { state, act, busy } = useApp();
  const { nameOf } = useHouse();
  const [dreaded, setDreaded] = useState(false);
  const { offer } = task;
  const undo = () => api(`tasks/${task.id}/undo-price`);

  if (offer?.byId === state.me.id) {
    return (
      <div className="price">
        <p className="dim">{t("price.yourOffer", { points: points(offer.points) })}</p>
        <button type="button" disabled={busy} onClick={() => act({ run: undo, say: () => t("notice.undone") })}>
          {t("price.yourOfferUndo")}
        </button>
      </div>
    );
  }

  const extra = dreaded ? state.grid.DREADED : 0;
  return (
    <div className="price">
      <p className="dim">
        {offer ? t("price.offered", { name: nameOf(offer.byId), points: points(offer.points) }) : t("price.pick")}
      </p>
      {offer && (
        <button
          type="button"
          className="go"
          disabled={busy}
          onClick={() =>
            act({
              run: () => api(`tasks/${task.id}/agree`, { body: { offerId: offer.id } }),
              say: () => t("notice.priced", { title: task.title, points: points(offer.points) }),
              undo,
            })
          }
        >
          {t("price.agree", { points: offer.points })}
        </button>
      )}
      <div className="choices" role="group" aria-label={t("price.pick")}>
        {EFFORTS.map((effort) => {
          const value = state.grid[effort] + extra;
          return (
            <button
              key={effort}
              type="button"
              disabled={busy}
              onClick={() =>
                act({
                  run: () => api<{ outcome: "priced" | "offered" }>(`tasks/${task.id}/price`, { body: { effort, dreaded } }),
                  say: ({ outcome }) => t(`notice.${outcome}`, { title: task.title, points: points(value) }),
                  undo,
                })
              }
            >
              {t("price.choice", { effort: t(`effort.${effort}`), points: value })}
            </button>
          );
        })}
      </div>
      <label className="tick">
        <input type="checkbox" checked={dreaded} onChange={(e) => setDreaded(e.target.checked)} />
        <span>
          {t("price.dreaded", { points: state.grid.DREADED })}
          <small>{t("price.dreadedHint")}</small>
        </span>
      </label>
    </div>
  );
}

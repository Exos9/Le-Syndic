"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useApp, useHouse } from "@/components/app-state";
import { Screen } from "@/components/shell";
import { api } from "@/lib/api";
import { formatDay, points, t } from "@/lib/text";
import type { GridChangeView } from "@/server/views/state";

const EFFORTS = ["TINY", "MEDIUM", "BIG", "DREADED"] as const;
const THEMES = ["system", "light", "dark"] as const;
type Effort = (typeof EFFORTS)[number];

const patchMe = (body: unknown) => api("me", { method: "PATCH", body });

export default function Settings() {
  const router = useRouter();
  return (
    <Screen title={t("settings.title")} back="/">
      <Away />
      <Name />
      <Theme />
      <h2>{t("settings.grid")}</h2>
      <p className="dim">{t("settings.gridHint")}</p>
      {EFFORTS.map((effort) => (
        <GridRow key={effort} effort={effort} />
      ))}
      <button
        type="button"
        className="sign-out"
        onClick={async () => {
          await api("auth/logout").catch(() => {});
          router.replace("/sign-in");
        }}
      >
        {t("settings.signOut")}
      </button>
    </Screen>
  );
}

function Away() {
  const { act, busy } = useApp();
  const { me } = useHouse();
  const [until, setUntil] = useState("");
  const before = me.away ? { on: true, until: me.awayUntil } : { on: false };
  const change = (away: { on: boolean; until?: string | null }) =>
    act({
      run: () => patchMe({ away }),
      say: () => t(away.on ? "notice.awayOn" : "notice.awayOff"),
      undo: () => patchMe({ away: before }),
    });
  return (
    <section>
      <h2>{t("settings.away")}</h2>
      <p className="dim">{t("settings.awayHint")}</p>
      {me.away ? (
        <>
          <p>{me.awayUntil ? t("house.awayUntil", { date: formatDay(me.awayUntil) }) : t("house.away")}</p>
          <button type="button" className="go" disabled={busy} onClick={() => change({ on: false })}>
            {t("settings.awayOff")}
          </button>
        </>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void change({ on: true, until: until || null });
          }}
        >
          <label className="field">
            <span>{t("settings.awayUntil")}</span>
            <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} />
          </label>
          <button className="go" disabled={busy}>
            {t("settings.awayOn")}
          </button>
        </form>
      )}
    </section>
  );
}

function Name() {
  const { act, busy } = useApp();
  const { me } = useHouse();
  const [name, setName] = useState(me.name);
  const save = (event: FormEvent) => {
    event.preventDefault();
    const before = me.name;
    void act({
      run: () => patchMe({ name }),
      say: () => t("notice.saved"),
      undo: async () => {
        await patchMe({ name: before });
        setName(before);
      },
    });
  };
  return (
    <form onSubmit={save}>
      <h2>
        <label htmlFor="name">{t("settings.name")}</label>
      </h2>
      <div className="add-row">
        <input id="name" type="text" required maxLength={40} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
        <button disabled={busy}>{t("common.save")}</button>
      </div>
    </form>
  );
}

function Theme() {
  const { state, act, busy } = useApp();
  return (
    <section>
      <h2 id="theme">{t("settings.theme")}</h2>
      <div className="segments" role="group" aria-labelledby="theme">
        {THEMES.map((theme) => (
          <button
            key={theme}
            type="button"
            disabled={busy}
            aria-pressed={state.me.theme === theme}
            onClick={() =>
              act({
                run: () => patchMe({ theme }),
                say: () => t("notice.saved"),
                undo: () => patchMe({ theme: state.me.theme }),
              })
            }
          >
            {t(`settings.${theme}`)}
          </button>
        ))}
      </div>
    </section>
  );
}

function GridRow({ effort }: { effort: Effort }) {
  const { state, act, busy } = useApp();
  const now = state.grid[effort];
  const [value, setValue] = useState(String(now));
  const name = t(`effort.${effort}`);
  const offer = state.gridOffers.find((change) => change.effort === effort);

  if (offer) return <GridOffer offer={offer} />;
  return (
    <form
      className="grid-row"
      onSubmit={(event) => {
        event.preventDefault();
        if (Number(value) === now) return;
        void act({
          run: () => api("grid", { body: { effort, points: Number(value) } }),
          say: () => t("notice.gridOffered", { effort: name, points: points(Number(value)) }),
        });
      }}
    >
      <span>{t("settings.gridNow", { effort: name, points: now })}</span>
      <input
        type="number"
        inputMode="numeric"
        min={1}
        max={100}
        required
        aria-label={t("settings.gridInput", { effort: name })}
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      <button disabled={busy}>{t("settings.suggest")}</button>
    </form>
  );
}

function GridOffer({ offer }: { offer: GridChangeView }) {
  const { state, act, busy } = useApp();
  const { nameOf } = useHouse();
  const words = {
    name: nameOf(offer.byId),
    effort: t(`effort.${offer.effort}`),
    points: points(offer.newPoints),
    old: offer.oldPoints,
  };
  const withdraw = () => act({ run: () => api(`grid/${offer.id}/withdraw`), say: () => t("notice.gridWithdrawn") });
  const mine = offer.byId === state.me.id;
  return (
    <div className="grid-offer">
      <p>{t(mine ? "settings.gridYours" : "settings.gridOffer", words)}</p>
      <div className="choices">
        {!mine && (
          <button
            type="button"
            className="go"
            disabled={busy}
            onClick={() => act({ run: () => api(`grid/${offer.id}/agree`), say: () => t("notice.gridAgreed", words) })}
          >
            {t("common.agree")}
          </button>
        )}
        <button type="button" disabled={busy} onClick={withdraw}>
          {mine ? t("settings.withdraw") : t("settings.decline", { points: offer.oldPoints })}
        </button>
      </div>
    </div>
  );
}

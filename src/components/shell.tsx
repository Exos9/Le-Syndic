"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { t } from "@/lib/text";
import { useApp, useHouse } from "./app-state";

const TABS = [
  { href: "/", key: "today", under: ["/"] },
  { href: "/lists", key: "lists", under: ["/lists", "/tasks", "/prices"] },
  { href: "/shop", key: "shop", under: ["/shop"] },
  { href: "/play", key: "play", under: ["/play"] },
];

/** Gives the page its person's colour, the tabs and the Undo bar. */
export function Shell({ children }: { children: ReactNode }) {
  const { me } = useHouse();
  return (
    <div className={`shell mine-${me.colour}`}>
      {children}
      <NoticeBar />
      <Tabs />
    </div>
  );
}

function Tabs() {
  const path = usePathname();
  return (
    <nav className="tabs" aria-label={t("nav.label")}>
      <ul>
        {TABS.map(({ href, key, under }) => {
          const current = under.some((u) => (u === "/" ? path === "/" : path === u || path.startsWith(`${u}/`)));
          return (
            <li key={key}>
              <Link href={href} aria-current={current ? "page" : undefined}>
                {t(`nav.${key}`)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Stays until it is closed or the next change, so there is no rush to read it. */
function NoticeBar() {
  const { notice, act, dismiss, busy } = useApp();
  return (
    <div className="notice-area" role="status">
      {notice && (
        <div className="notice">
          <p>{notice.text}</p>
          {notice.undo && (
            <button type="button" disabled={busy} onClick={() => act({ run: notice.undo!, say: () => t("notice.undone") })}>
              {t("common.undo")}
            </button>
          )}
          <button type="button" className="notice-close" aria-label={t("common.close")} onClick={dismiss}>
            <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
              <path d="M4 4l12 12M16 4L4 16" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      )}
    </div>
  );
}

export function SettingsLink() {
  return (
    <Link className="settings-link" href="/settings" aria-label={t("nav.settings")}>
      <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
        <path d="M4 7h9M19 7h1M4 17h1M11 17h9" />
        <circle cx="16" cy="7" r="2.6" />
        <circle cx="8" cy="17" r="2.6" />
      </svg>
    </Link>
  );
}

/** The header of every screen but Today, which has the house. */
export function Screen({ title, back, line, children }: { title: string; back?: string; line?: string; children: ReactNode }) {
  return (
    <>
      <header className="bar">
        <div className="wrap bar-row">
          {back && (
            <Link className="back" href={back} aria-label={t("common.back")}>
              <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
                <path d="M12.5 3.5L6 10l6.5 6.5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </Link>
          )}
          <h1>{title}</h1>
          <SettingsLink />
        </div>
      </header>
      <main className="wrap">
        {line && <p className="syndic">{line}</p>}
        {children}
      </main>
    </>
  );
}

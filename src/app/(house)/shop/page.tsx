"use client";

import { useHouse } from "@/components/app-state";
import { Screen } from "@/components/shell";
import { points, t } from "@/lib/text";

export default function Shop() {
  const { me } = useHouse();
  return (
    <Screen title={t("shop.title")}>
      <p className="empty">{t("shop.balance", { points: points(me.balance) })}</p>
      <p>{t("shop.soon")}</p>
    </Screen>
  );
}

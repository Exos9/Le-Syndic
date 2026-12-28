import { Screen } from "@/components/shell";
import { t } from "@/lib/text";

export default function Play() {
  return (
    <Screen title={t("play.title")}>
      <p className="empty">{t("play.soon")}</p>
    </Screen>
  );
}

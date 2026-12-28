import { redirect } from "next/navigation";
import { t } from "@/lib/text";
import { currentActor } from "@/server/http";

const PROBLEMS = ["not-a-resident", "failed", "unavailable"];

export default async function SignIn({ searchParams }: PageProps<"/sign-in">) {
  if (await currentActor()) redirect("/");
  const { problem } = await searchParams;
  return (
    <main className="sign-in">
      <div className="wrap">
        <svg viewBox="0 0 440 58" className="roof" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 58 56 12h328l56 46z" fill="#cf3a20" />
          <path d="M220 12h164l56 46H220z" fill="#b22f18" />
        </svg>
        <div className="sign-in-card">
          <h1>{t("app.name")}</h1>
          <p>{t("signIn.intro")}</p>
          {typeof problem === "string" && PROBLEMS.includes(problem) && (
            <p role="alert" className="problem">
              {t(`signIn.${problem}`)}
            </p>
          )}
          {/* A full page load: the sign-in service is another site. */}
          <a className="button go big" href="/api/auth/login">
            {t("signIn.button")}
          </a>
        </div>
      </div>
    </main>
  );
}

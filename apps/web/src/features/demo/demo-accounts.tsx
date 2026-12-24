import type { InferResponseType } from "hono/client";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { isLanguage, languages } from "../../i18n";
import type { api } from "../../lib/api";

export type Demo = NonNullable<
  InferResponseType<typeof api.instance.$get, 200>["demo"]
>;

/** The demo logins offered under the sign-in form. */
export function DemoAccounts({
  demo,
  disabled,
  onSignIn,
}: {
  demo: Demo;
  disabled: boolean;
  onSignIn: (email: string, password: string) => void;
}) {
  const { t } = useTranslation("demo");
  return (
    <section className="flex flex-col gap-3 border-border border-t pt-6">
      <h2 className="font-semibold font-serif text-xl">{t("title")}</h2>
      <p className="text-[15px] text-ink-muted leading-[22px]">
        {t("intro", { password: demo.password })}
      </p>
      <ul className="flex flex-col gap-2">
        {demo.accounts.map((account) => (
          <li
            key={account.email}
            className="flex items-center justify-between gap-3 rounded-[10px] border border-control bg-surface p-3"
          >
            <div className="flex min-w-0 flex-col">
              <span className="font-medium text-sm">
                {account.name}{" "}
                <span className="font-normal text-ink-muted">
                  {isLanguage(account.language)
                    ? languages[account.language]
                    : t(`roles.${account.role}`)}
                </span>
              </span>
              <span className="truncate text-ink-muted text-sm">
                {account.email}
              </span>
            </div>
            <Button
              variant="secondary"
              disabled={disabled}
              onClick={() => onSignIn(account.email, demo.password)}
            >
              {t("signInAs", { name: account.name })}
            </Button>
          </li>
        ))}
      </ul>
      <p className="text-ink-muted text-sm">{t("reset")}</p>
      <p className="text-ink-muted text-sm">
        {t("hosting.note")}{" "}
        <a
          href={t("hosting.url")}
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold"
        >
          {t("hosting.link")}
        </a>
      </p>
    </section>
  );
}

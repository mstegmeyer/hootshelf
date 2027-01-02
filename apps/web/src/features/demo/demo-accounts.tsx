import type { InferResponseType } from "hono/client";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { FormError } from "../../components/ui/field";
import { isLanguage, languages } from "../../i18n";
import type { api } from "../../lib/api";
import { cn } from "../../lib/cn";

export type Demo = NonNullable<
  InferResponseType<typeof api.instance.$get, 200>["demo"]
>;

/** The demo logins offered beside the sign-in form. */
export function DemoAccounts({
  demo,
  pending,
  blocked,
  error,
  onSignIn,
}: {
  demo: Demo;
  /** The email of the account that is being signed in to. */
  pending?: string;
  blocked: boolean;
  error?: string;
  onSignIn: (email: string, password: string) => void;
}) {
  const { t } = useTranslation("demo");
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="flex min-w-0 flex-1 flex-col gap-3 border-border border-b pb-8 md:border-r md:border-b-0 md:pr-12 md:pb-0"
    >
      <h2
        id={id}
        className="font-semibold font-serif text-[28px] leading-[34px]"
      >
        {t("title")}
      </h2>
      <p className="text-[15px] text-ink-muted leading-[22px]">{t("intro")}</p>
      <ul className="grid grid-cols-2 gap-2">
        {demo.accounts.map((account) => {
          const detail = isLanguage(account.language)
            ? languages[account.language]
            : t(`roles.${account.role}`);
          return (
            <li
              key={account.email}
              className={cn(account.role === "admin" && "col-span-2")}
            >
              <Button
                variant="secondary"
                pending={pending === account.email}
                blocked={blocked}
                aria-label={`${t("signInAs", { name: account.name })}, ${detail}`}
                onClick={() => onSignIn(account.email, demo.password)}
                className="h-auto min-h-11 w-full flex-wrap justify-between gap-x-2 gap-y-0 px-3 py-1.5"
              >
                {account.name}
                <span className="font-normal text-ink-muted">{detail}</span>
              </Button>
            </li>
          );
        })}
      </ul>
      <FormError>{error}</FormError>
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

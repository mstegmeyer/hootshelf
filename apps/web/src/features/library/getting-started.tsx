import { useInfiniteQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Link, type LinkProps } from "@tanstack/react-router";
import { Circle, CircleCheck } from "lucide-react";
import { type ReactNode, useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { sessionQuery } from "../../lib/session";
import { phoneAppSectionId } from "../account/phone-app";
import { useFind } from "../find/use-find";
import { usersQuery } from "../users/queries";
import {
  type GettingStartedStep,
  gettingStartedSteps,
  hasOpenDataStep,
  readGettingStarted,
  showsGettingStarted,
  writeGettingStarted,
} from "./getting-started-steps";

/** Where each step is done; books are added in "Find or add". */
const targets = {
  people: { to: "/settings/household" },
  places: { to: "/library", search: { view: "shelves" } },
  books: null,
  phone: { to: "/settings/devices", hash: phoneAppSectionId },
} satisfies Record<GettingStartedStep, LinkProps | null>;

/**
 * The "Get started" card at the top of the Library page: the steps that make
 * the library useful for a household, until they are done or it is hidden.
 */
export function GettingStarted({
  summary,
}: {
  summary: { books: number; locations: number } | undefined;
}) {
  const { t } = useTranslation("onboarding");
  const titleId = useId();
  const find = useFind();
  const { data: session } = useSuspenseQuery(sessionQuery);
  const isAdmin = session?.user.role === "admin";
  const [state, setState] = useState(() => readGettingStarted(localStorage));
  const users = useInfiniteQuery({
    ...usersQuery,
    enabled: isAdmin && !state.hidden,
  });

  const steps =
    state.hidden || !summary || (isAdmin && !users.data)
      ? undefined
      : gettingStartedSteps({
          isAdmin,
          userCount: users.data?.pages[0]?.items.length ?? 0,
          summary,
          phoneOpened: state.phoneOpened,
        });
  const opensSetup = steps !== undefined && hasOpenDataStep(steps);

  // Remember that this browser saw the household setting up, so the card stays
  // for the phone step once the data steps are done.
  useEffect(() => {
    if (opensSetup && !state.seenOpen) {
      setState(writeGettingStarted(localStorage, { seenOpen: true }));
    }
  }, [opensSetup, state.seenOpen]);

  if (!steps || !showsGettingStarted(state, steps)) return null;

  const change = (changes: Parameters<typeof writeGettingStarted>[1]) =>
    setState(writeGettingStarted(localStorage, changes));

  return (
    <section
      aria-labelledby={titleId}
      className="mb-6 flex flex-col gap-4 rounded-xl border border-border bg-surface p-5"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h2
            id={titleId}
            className="font-semibold font-serif text-[22px] leading-7"
          >
            {t("title")}
          </h2>
          <p className="text-ink-muted text-sm">{t("intro")}</p>
        </div>
        <Button
          variant="ghost"
          className="h-11 shrink-0 px-3 md:h-9"
          onClick={() => change({ hidden: true })}
        >
          {t("hide")}
        </Button>
      </div>
      <ol className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {steps.map(({ step, done }) => (
          <li key={step} className="flex">
            <StepLink
              target={targets[step]}
              onOpen={() => find.open()}
              done={done}
              onClick={
                step === "phone"
                  ? () => change({ phoneOpened: true })
                  : undefined
              }
              title={t(`steps.${step}.title`)}
            >
              {t(`steps.${step}.text`)}
            </StepLink>
          </li>
        ))}
      </ol>
    </section>
  );
}

function StepLink({
  target,
  onOpen,
  done,
  onClick,
  title,
  children,
}: {
  target: LinkProps | null;
  /** What a step without a page opens. */
  onOpen: () => void;
  done: boolean;
  onClick?: () => void;
  title: string;
  children: ReactNode;
}) {
  const { t } = useTranslation("onboarding");
  const Icon = done ? CircleCheck : Circle;
  const className =
    "flex flex-1 gap-3 rounded-lg border border-border p-3.5 text-ink no-underline hover:bg-raised hover:text-ink";
  const content = (
    <>
      <Icon
        aria-hidden
        size={20}
        className={done ? "shrink-0 text-accent" : "shrink-0 text-control"}
      />
      <span className="flex flex-col gap-0.5">
        <span
          className={
            done
              ? "font-semibold text-ink-muted text-sm line-through"
              : "font-semibold text-sm"
          }
        >
          {title}
          {done && <span className="sr-only">{` (${t("done")})`}</span>}
        </span>
        <span className="text-[13px] text-ink-muted leading-5">{children}</span>
      </span>
    </>
  );
  return target ? (
    <Link {...target} onClick={onClick} className={className}>
      {content}
    </Link>
  ) : (
    <button
      type="button"
      onClick={onOpen}
      className={`${className} cursor-pointer text-left`}
    >
      {content}
    </button>
  );
}

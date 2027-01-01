import {
  useQueryClient,
  useQueryErrorResetBoundary,
} from "@tanstack/react-query";
import {
  type ErrorComponentProps,
  Link,
  useLocation,
  useRouter,
} from "@tanstack/react-router";
import { createContext, type ReactNode, use } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "../../lib/api";
import { cn } from "../../lib/cn";
import { useErrorMessage } from "../../lib/use-error-message";
import { Button, buttonVariants } from "../ui/button";
import { Logo } from "./logo";
import { navItems } from "./nav";

/** Inline error and retry state for data pages and sections. */
export function QueryError({
  error,
  onRetry,
  className,
}: {
  error: Error;
  onRetry: () => void;
  className?: string;
}) {
  const { t } = useTranslation("common");
  const errorMessage = useErrorMessage();
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center gap-3 rounded-card border border-border border-dashed bg-surface px-6 py-10 text-center text-ink-muted text-sm",
        className,
      )}
    >
      <p>{errorMessage(error)}</p>
      <Button variant="secondary" onClick={onRetry}>
        {t("errors.retry")}
      </Button>
    </div>
  );
}

/** Whether a page is shown beside the menu, which then goes on around it. */
export const InShellContext = createContext(false);

/** Says in place of a page that there is none. Without the menu it is the window. */
function PageNotice({
  title,
  text,
  alert = false,
  children,
}: {
  title: string;
  text: string;
  alert?: boolean;
  children: ReactNode;
}) {
  const inShell = use(InShellContext);
  const notice = (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="font-serif text-page">{title}</h1>
        <p
          role={alert ? "alert" : undefined}
          className="text-[15px] text-ink-muted leading-[22px]"
        >
          {text}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </>
  );
  if (inShell) {
    return (
      <div className="mx-auto flex max-w-[480px] flex-col items-center gap-5 py-[18dvh] text-center *:last:justify-center">
        {notice}
      </div>
    );
  }
  return (
    <main className="mx-auto flex min-h-dvh max-w-[420px] flex-col items-start justify-center gap-5 px-6 py-16">
      <Logo />
      {notice}
    </main>
  );
}

/** What the menu calls the page at this address. */
function useMenuName() {
  const { t } = useTranslation("common");
  const path = useLocation({ select: ({ pathname }) => pathname });
  const item = navItems.find(({ to }) => to === path);
  return item && t(`nav.${item.key}`);
}

/** Router fallback rendered when a route throws an uncaught error. */
export function RouteError({ error, reset }: ErrorComponentProps) {
  const { t } = useTranslation("common");
  const errorMessage = useErrorMessage();
  const router = useRouter();
  const queryClient = useQueryClient();
  const queries = useQueryErrorResetBoundary();
  const inShell = use(InShellContext);
  const page = useMenuName();
  // A mistake in the page may be a `TypeError` too, like a request that got no
  // answer: only the latter is the error of a query.
  const unanswered =
    !(error instanceof ApiError) &&
    queryClient
      .getQueryCache()
      .getAll()
      .some(({ state }) => state.error === error);
  const title = page
    ? t("errors.pageFailed", { page })
    : t("errors.thisPageFailed");

  return (
    <PageNotice
      alert
      title={inShell ? title : t("errors.pageTitle")}
      text={
        inShell && !unanswered
          ? t("errors.pageFailedText")
          : error instanceof Error
            ? errorMessage(error)
            : t("errors.generic")
      }
    >
      <Button
        onClick={() => {
          // Otherwise a query that failed would fail again without asking.
          queries.reset();
          reset();
          void router.invalidate();
        }}
      >
        {t("errors.retry")}
      </Button>
      <Link to="/library" className={buttonVariants({ variant: "secondary" })}>
        {t("errors.backToLibrary")}
      </Link>
    </PageNotice>
  );
}

/** Router fallback rendered when no route matches the URL. */
export function NotFoundPage() {
  const { t } = useTranslation("common");
  return (
    <PageNotice
      title={t("errors.notFoundTitle")}
      text={t("errors.notFoundText")}
    >
      <Link to="/library" className={buttonVariants()}>
        {t("errors.backToLibrary")}
      </Link>
    </PageNotice>
  );
}

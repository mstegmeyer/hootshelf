import {
  type ErrorComponentProps,
  Link,
  useRouter,
} from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { cn } from "../../lib/cn";
import { useErrorMessage } from "../../lib/use-error-message";
import { Button, buttonVariants } from "../ui/button";
import { Logo } from "./logo";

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
        "flex flex-col items-center gap-3 rounded-xl border border-border border-dashed bg-surface px-6 py-10 text-center text-ink-muted text-sm",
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

/** Router fallback rendered when a route throws an uncaught error. */
export function RouteError({ error, reset }: ErrorComponentProps) {
  const { t } = useTranslation("common");
  const errorMessage = useErrorMessage();
  const router = useRouter();
  const message =
    error instanceof Error ? errorMessage(error) : t("errors.generic");

  return (
    <main className="mx-auto flex min-h-dvh max-w-[420px] flex-col items-start justify-center gap-5 px-6 py-16">
      <Logo />
      <div className="flex flex-col gap-2">
        <h1 className="font-semibold font-serif text-[28px] leading-[34px]">
          {t("errors.pageTitle")}
        </h1>
        <p role="alert" className="text-[15px] text-ink-muted leading-[22px]">
          {message}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          onClick={() => {
            reset();
            void router.invalidate();
          }}
        >
          {t("errors.retry")}
        </Button>
        <Link
          to="/library"
          className={buttonVariants({ variant: "secondary" })}
        >
          {t("errors.backToLibrary")}
        </Link>
      </div>
    </main>
  );
}

/** Router fallback rendered when no route matches the URL. */
export function NotFoundPage() {
  const { t } = useTranslation("common");
  return (
    <main className="mx-auto flex min-h-dvh max-w-[420px] flex-col items-start justify-center gap-5 px-6 py-16">
      <Logo />
      <div className="flex flex-col gap-2">
        <h1 className="font-semibold font-serif text-[28px] leading-[34px]">
          {t("errors.notFoundTitle")}
        </h1>
        <p className="text-[15px] text-ink-muted leading-[22px]">
          {t("errors.notFoundText")}
        </p>
      </div>
      <Link to="/library" className={buttonVariants()}>
        {t("errors.backToLibrary")}
      </Link>
    </main>
  );
}

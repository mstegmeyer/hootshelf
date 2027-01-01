import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Button, buttonVariants } from "../../components/ui/button";
import { FormError } from "../../components/ui/field";
import { useFormat } from "../../lib/format";
import { BookCover } from "../books/book-cover";
import type { Arrived, Run } from "./run-store";

/** Takes the focus that a button leaves behind which is gone. */
export const takeLostFocus = (element: HTMLElement | null) => {
  const focused = document.activeElement;
  if (element && (focused === document.body || focused?.id === "main")) {
    element.focus({ preventScroll: true });
  }
};

function Covers({ books }: { books: Arrived[] }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {books.map((book) => (
        <li key={book.key} className="animate-pop">
          <BookCover
            id={book.bookId}
            title={book.title}
            authors={book.authors}
            imageUrl={book.coverUrl}
            size="small"
          />
          <span className="sr-only">{book.title}</span>
        </li>
      ))}
    </ul>
  );
}

export function Progress({
  run,
  error,
  rest,
  undecided,
  problemText,
  onStop,
  onRest,
  onCheckAgain,
}: {
  run: Exclude<Run, { state: "choosing" }>;
  error: string | null;
  /** How many items are left in the folder. */
  rest: number;
  /** How many of them need a decision. */
  undecided: number;
  problemText: (code: string) => string;
  onStop: () => void;
  onRest: () => void;
  onCheckAgain: () => void;
}) {
  const { t } = useTranslation("imports");
  const format = useFormat();
  if (run.state === "running") {
    const percent =
      run.count === 0 ? 100 : Math.floor((run.done / run.count) * 100);
    const label = t("progress", { done: run.done, count: run.count });
    return (
      <div className="mb-6 flex flex-col gap-3 rounded-xl border border-border bg-surface p-4">
        <div
          role="progressbar"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="h-2 overflow-hidden rounded-full bg-chip"
        >
          <div
            className="h-full bg-accent transition-[width] duration-(--d-settle) ease-settle"
            style={{ width: `${percent}%` }}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 text-[13px] text-ink-muted leading-[18px]">
          <span>{label}</span>
          <Button ref={takeLostFocus} variant="secondary" onClick={onStop}>
            {t("stop")}
          </Button>
        </div>
        <Covers books={run.arrived} />
      </div>
    );
  }
  return (
    <div className="mb-6 flex flex-col gap-3 rounded-xl border border-border bg-surface p-5">
      <h3 ref={takeLostFocus} tabIndex={-1} className="font-serif text-section">
        {t("arrived", {
          count: run.added,
          formatted: format.number(run.added),
        })}
      </h3>
      {run.state === "stopped" && <p>{t("stopped")}</p>}
      {error && <FormError>{error}</FormError>}
      {run.failures.length > 0 && (
        <>
          <p>{t("failed", { count: run.failures.length })}</p>
          <ul className="flex flex-col gap-1 text-sm">
            {run.failures.map(({ key, title, problem }) => (
              <li key={key}>
                <span className="font-semibold">{title}</span>{" "}
                {problemText(problem.code)}
              </li>
            ))}
          </ul>
        </>
      )}
      <Covers books={run.arrived} />
      {undecided > 0 && (
        <p>
          {t("groups.decision", {
            count: undecided,
            formatted: format.number(undecided),
          })}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {run.added > 0 && (
          <Link to="/library" className={buttonVariants()}>
            {t("lookAtThem")}
          </Link>
        )}
        <Button variant="secondary" onClick={rest ? onRest : onCheckAgain}>
          {t(rest ? "backToRest" : "checkAgain")}
        </Button>
      </div>
    </div>
  );
}

import type { ReactNode } from "react";

export type Answer = {
  key: string;
  label: string;
  sub?: ReactNode;
  cover?: ReactNode;
  onClick: () => void;
};

/** What a file says, and its possible answers, one tap each. */
export function DecisionRow({
  id,
  title,
  question,
  answers,
  children,
}: {
  id: string;
  title: string;
  question: ReactNode;
  answers: Answer[];
  /** What else the row offers, such as the search. */
  children?: ReactNode;
}) {
  return (
    <li
      data-decision={id}
      aria-label={title}
      className="flex flex-col gap-3 border-border border-t px-4 py-3 first:border-t-0"
    >
      <p className="break-words text-sm">{question}</p>
      <div className="flex flex-wrap items-stretch gap-2">
        {answers.map((answer) => (
          <button
            key={answer.key}
            type="button"
            onClick={answer.onClick}
            className="flex min-h-11 max-w-full cursor-pointer items-center gap-3 rounded-xl border border-border bg-raised px-3 py-2 text-left transition-colors hover:bg-chip forced-colors:border"
          >
            {answer.cover}
            <span className="flex min-w-0 flex-col">
              <span className="font-semibold text-sm">{answer.label}</span>
              {answer.sub && (
                <span className="text-[13px] text-ink-muted leading-[18px]">
                  {answer.sub}
                </span>
              )}
            </span>
          </button>
        ))}
      </div>
      {children}
    </li>
  );
}

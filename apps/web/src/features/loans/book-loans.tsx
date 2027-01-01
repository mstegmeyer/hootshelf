import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { LoadMore } from "../../components/ui/load-more";
import { useHeld } from "../../lib/held";
import { useReturned } from "../people/returned-list";
import { LoanPerson, useLoanPeriod } from "../people/returned-row";
import { heldLoan } from "./loan-dialogs";

const atFirst = 3;

/** Who has had the book, and when. Nothing for a book that never went. */
export function BookLoans({ bookId }: { bookId: string }) {
  const { t } = useTranslation(["people", "loans"]);
  const { query, loans: returned } = useReturned({ bookId });
  const period = useLoanPeriod();
  const { has } = useHeld();
  const [showsAll, setShowsAll] = useState(false);
  const loans = returned.filter((loan) => !has(heldLoan(loan)));
  if (loans.length === 0) return null;
  const total = query.data?.pages[0]?.total ?? loans.length;

  return (
    <div className="mt-2 flex flex-col items-start gap-1.5 text-sm">
      <h3 className="font-semibold">{t("history")}</h3>
      <ul className="flex flex-col gap-1">
        {(showsAll ? loans : loans.slice(0, atFirst)).map((loan) => (
          <li key={loan.id} className="[overflow-wrap:anywhere]">
            <LoanPerson loan={loan} />
            <span className="text-ink-muted">, {period(loan)}</span>
          </li>
        ))}
      </ul>
      {showsAll ? (
        <LoadMore list={query} className="self-start">
          {t("loans:loadMore")}
        </LoadMore>
      ) : (
        loans.length > atFirst && (
          <Button
            variant="ghost"
            size="small"
            onClick={() => setShowsAll(true)}
          >
            {t("away.showAll", { count: total })}
          </Button>
        )
      )}
    </div>
  );
}

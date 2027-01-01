import { useInfiniteQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { LoadMore } from "../../components/ui/load-more";
import { useHeld } from "../../lib/held";
import { heldBook } from "../books/removal";
import { useLoanSheet } from "../loans/loan-sheet";
import { type Loan, type LoansOf, loansQuery } from "../loans/queries";
import { ReturnedRow } from "./returned-row";
import { SectionError } from "./section";

/** Returned loans, latest first: everyone's, or those `of` one person. */
export function useReturned(of?: LoansOf, kept: readonly Loan[] = []) {
  const query = useInfiniteQuery(loansQuery("returned", of));
  const { has } = useHeld();
  const loans = (query.data?.pages.flatMap((page) => page.items) ?? []).filter(
    // One marked returned a moment ago still has its row with the open ones.
    (loan) =>
      !has(heldBook(loan.book.id)) && !kept.some(({ id }) => id === loan.id),
  );
  return { query, loans };
}

export function ReturnedList({
  query,
  loans,
  showPerson,
}: ReturnType<typeof useReturned> & { showPerson?: boolean }) {
  const { t } = useTranslation("loans");
  const sheet = useLoanSheet();
  if (query.isLoadingError) return <SectionError queries={[query]} />;
  return (
    <>
      <ul>
        {loans.map((loan) => (
          <ReturnedRow
            key={loan.id}
            loan={loan}
            among={loans}
            showPerson={showPerson}
            onOpen={sheet.open}
          />
        ))}
      </ul>
      <LoadMore list={query} className="self-start">
        {t("loadMore")}
      </LoadMore>
      {sheet.element}
    </>
  );
}

import { RefreshCw, Undo2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import type { Candidate } from "../books/queries";
import type { RowLookup } from "./lookups";

// What the import pages share about looking their rows up in the catalogues.

function statusOf(lookup: RowLookup<Candidate, unknown>) {
  switch (lookup.state) {
    case "found":
      return {
        text: foundText[lookup.by],
        isError: false,
        action: "fetch.chooseAnother",
        candidates: lookup.candidates,
        otherBook: lookup.otherBook,
      } as const;
    case "unsure":
      return {
        text: "fetch.unsure",
        isError: false,
        action: "fetch.choose",
        candidates: lookup.candidates,
        otherBook: lookup.otherBook,
      } as const;
    case "failed":
      return {
        text: `fetch.${lookup.reason}`,
        isError: true,
        action: "fetch.choose",
        candidates: [] as Candidate[],
        otherBook: undefined,
      } as const;
    default:
      return null;
  }
}

const foundText = {
  isbn: "fetch.byIsbn",
  title: "fetch.byTitle",
  user: null,
} as const;

/**
 * What a row says about its lookup, always with a way to another book: also an
 * ISBN may be wrong.
 */
export function LookupStatus({
  lookup,
  title,
  onChoose,
}: {
  lookup: RowLookup<Candidate, unknown>;
  title: string;
  onChoose: (candidates: Candidate[]) => void;
}) {
  const { t } = useTranslation("imports");
  const status = statusOf(lookup);
  if (!status) return null;
  return (
    <p className="text-[13px] leading-[18px]">
      {status.otherBook &&
        `${t("fetch.otherBook", { title: status.otherBook })} `}
      {status.text && (
        <span className={status.isError ? "text-danger" : undefined}>
          {t(status.text)}
        </span>
      )}{" "}
      <button
        type="button"
        aria-label={`${t(status.action)}: ${title}`}
        onClick={() => onChoose(status.candidates)}
        className="cursor-pointer font-semibold text-accent underline hover:text-accent-hover"
      >
        {t(status.action)}
      </button>
    </p>
  );
}

/** Fetches a row's details, or goes back to those of its files. */
export function FetchButton({
  title,
  source,
  isFetched,
  isFetching,
  onFetch,
  onRevert,
}: {
  title: string;
  /** Where the details come from that it goes back to. */
  source: string;
  isFetched: boolean;
  isFetching: boolean;
  onFetch: () => void;
  onRevert: () => void;
}) {
  const { t } = useTranslation("imports");
  const label = isFetched
    ? t("fetch.revert", { source })
    : t("fetch.action", { title });
  return (
    <Button
      variant="ghost"
      className="size-10 shrink-0 p-0 text-accent hover:text-accent-hover"
      aria-label={label}
      title={label}
      pending={isFetching}
      onClick={isFetched ? onRevert : onFetch}
    >
      {isFetched ? (
        <Undo2 aria-hidden size={18} />
      ) : (
        <RefreshCw aria-hidden size={18} />
      )}
    </Button>
  );
}

import { searchStatus } from "@hootshelf/core";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { Dialog, DialogContent } from "../../components/ui/dialog";
import { cn } from "../../lib/cn";
import { useFormat } from "../../lib/format";
import { LineHits } from "./line-hits";
import { type LineScope, linesQuery, useKeptHits } from "./queries";

const limit = 100;

/** Searches the transcripts of one audiobook, or of the Library. */
export function LineSearchDialog({
  q = "",
  scope,
  closeFocus,
  onClose,
}: {
  q?: string;
  scope: LineScope;
  /** For an opener that is gone by then, such as a menu's item. */
  closeFocus?: () => HTMLElement | null;
  onClose: () => void;
}) {
  const { t } = useTranslation("transcripts");
  const field = useRef<HTMLInputElement>(null);
  // Radix only gives focus back to a `DialogTrigger`, and this has none.
  const [opener] = useState(() => document.activeElement);
  const [text, setText] = useState(q);
  const [asked, setAsked] = useState(q);

  useEffect(() => {
    const timer = setTimeout(() => setAsked(text), 300);
    return () => clearTimeout(timer);
  }, [text]);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title={scope.fileId ? t("search") : t("searchAll")}
        layout="sheet"
        // A fixed height, so the field stays put while the hits come and go.
        className="h-[640px] max-md:h-dvh"
        initialFocus={field}
        closeFocus={
          closeFocus ??
          (() =>
            opener instanceof HTMLElement && opener.isConnected ? opener : null)
        }
      >
        <input
          ref={field}
          type="search"
          enterKeyHint="search"
          autoCapitalize="none"
          aria-label={t("searchField")}
          placeholder={t("searchField")}
          value={text}
          onChange={(event) => setText(event.target.value)}
          className="h-11 shrink-0 rounded-lg border border-control bg-surface px-3 text-base text-ink md:h-10 md:text-sm"
        />
        <Results q={asked} scope={scope} onChosen={onClose} />
      </DialogContent>
    </Dialog>
  );
}

function Results({
  q,
  scope,
  onChosen,
}: {
  q: string;
  scope: LineScope;
  onChosen: () => void;
}) {
  const { t } = useTranslation(["transcripts", "reader"]);
  const format = useFormat();
  const { data, error, isPlaceholderData, refetch } = useQuery(
    linesQuery(q, limit, scope),
  );
  const keptHits = useKeptHits();
  const hits = keptHits(data?.items ?? []);
  const answer = data && {
    count: hits.length,
    stale: isPlaceholderData,
  };
  const status = error ? null : searchStatus(q, answer, limit);
  const message = () => {
    switch (status) {
      case "typeMore":
        return t("typeMore");
      case "searching":
        return t("reader:searching");
      case "nothing":
        return t("nothing");
      case "tooMany":
        return t("tooMany", { formatted: format.number(limit) });
      case "found":
        return t("reader:results", {
          count: answer?.count,
          formatted: format.number(answer?.count ?? 0),
        });
      case null:
        return "";
    }
  };
  return (
    <>
      {error && <QueryError error={error} onRetry={() => void refetch()} />}
      {/* While the words are too short, the answer is still an earlier one. */}
      {status !== "typeMore" && !error && answer && answer.count > 0 && (
        <LineHits
          hits={hits}
          inOneBook={scope.fileId !== undefined}
          onChosen={onChosen}
        />
      )}
      {/* Always there, so a screen reader hears it change. The number of
          hits is only for it: the others see them. */}
      <p
        role="status"
        className={cn(
          "text-ink-muted text-sm",
          (status === "found" || status === null) && "sr-only",
        )}
      >
        {message()}
      </p>
    </>
  );
}

import { lineQuery } from "@hootshelf/core";
import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { Button } from "../../components/ui/button";
import { useFormat } from "../../lib/format";
import type { LibraryFilters } from "../library/search";
import { LineHits } from "./line-hits";
import { linesQuery, useKeptHits } from "./queries";

const shown = 3;
/** All are asked for, so that the next move up when a transcript is removed. */
const limit = 100;

/**
 * Lines from audiobooks that fit the Library's search. Without any, the page
 * looks as it would without transcripts.
 */
export function LibraryLines({ filters }: { filters: LibraryFilters }) {
  // The search field has waited for the last key already.
  const q = filters.q ?? "";
  // Unmounted while too short, so no earlier hits come back with new words.
  return lineQuery(q) && <Lines q={q} filters={filters} />;
}

function Lines({ q, filters }: { q: string; filters: LibraryFilters }) {
  const { t } = useTranslation("transcripts");
  const format = useFormat();
  const headingId = useId();
  const [all, setAll] = useState(false);
  const { data, error, refetch } = useQuery(linesQuery(q, limit, { filters }));
  const keptHits = useKeptHits();
  const hits = keptHits(data?.items ?? []);
  if (data ? hits.length === 0 : !error) return null;
  return (
    <section
      aria-labelledby={headingId}
      className="mt-8 flex max-w-3xl flex-col gap-2"
    >
      <h2 id={headingId} className="font-semibold text-base">
        {t("inAudiobooks")}
      </h2>
      {data ? (
        <LineHits hits={all ? hits : hits.slice(0, shown)} />
      ) : (
        error && <QueryError error={error} onRetry={() => void refetch()} />
      )}
      {!all && hits.length > shown && (
        <Button
          variant="secondary"
          onClick={() => setAll(true)}
          className="self-start"
        >
          {t("showAll")}
        </Button>
      )}
      {all && data?.items.length === limit && (
        <p className="text-ink-muted text-sm">
          {t("tooMany", { formatted: format.number(limit) })}
        </p>
      )}
    </section>
  );
}

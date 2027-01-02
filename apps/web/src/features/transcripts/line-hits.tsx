import { clock, hitLeadMs } from "@hootshelf/core";
import type { InferResponseType } from "hono/client";
import { useTranslation } from "react-i18next";
import { useToast } from "../../components/ui/toast";
import type { api } from "../../lib/api";
import { useErrorMessage } from "../../lib/use-error-message";
import { useChapterName } from "../audiobooks/chapter-list";
import { usePlayer } from "../audiobooks/player";

export type LineHit = InferResponseType<
  typeof api.transcripts.search.$get,
  200
>["items"][number];

/** Plays from a line that was found. */
export function usePlayHit() {
  const player = usePlayer();
  const toast = useToast();
  const errorMessage = useErrorMessage();

  return ({ bookId, fileId, title, authors, coverUrl, start }: LineHit) => {
    const book = { id: bookId, title, authors, coverUrl };
    player.openAt(book, fileId, start, hitLeadMs).catch((error: unknown) => {
      const failure = error instanceof Error ? error : new Error(String(error));
      toast({ message: errorMessage(failure) });
    });
  };
}

/** Lines that were found; choosing one plays from it. */
export function LineHits({
  hits,
  inOneBook,
}: {
  hits: LineHit[];
  inOneBook?: boolean;
}) {
  const { t } = useTranslation("transcripts");
  const chapterName = useChapterName();
  const play = usePlayHit();

  return (
    <ul className="-mx-2 flex shrink-0 flex-col">
      {hits.map((hit) => {
        const place = [
          inOneBook ? null : hit.title,
          hit.chapter && chapterName(hit.chapter),
        ]
          .filter(Boolean)
          .join(" · ");
        return (
          <li key={`${hit.fileId} ${hit.start} ${hit.text}`}>
            <button
              type="button"
              onClick={() => play(hit)}
              className="flex min-h-11 w-full cursor-pointer items-baseline gap-3 rounded-lg px-2 py-2 text-left text-sm hover:bg-raised"
            >
              <span className="sr-only">
                {t("playFrom", { time: clock(hit.start) })}
              </span>
              <span
                aria-hidden
                className="w-14 shrink-0 text-ink-muted tabular-nums"
              >
                {clock(hit.start)}
              </span>
              <span className="flex min-w-0 flex-col gap-0.5 [overflow-wrap:anywhere]">
                <span>{hit.text}</span>
                {place && (
                  <span className="text-[13px] text-ink-muted leading-[18px]">
                    {place}
                  </span>
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

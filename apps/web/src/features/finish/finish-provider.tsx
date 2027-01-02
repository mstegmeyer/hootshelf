import { useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  type ReactNode,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "../../components/ui/toast";
import { useErrorMessage } from "../../lib/use-error-message";
import { type MyReading, myReadingQuery } from "../reading/queries";
import { FinishMoment, type Moment } from "./finish-moment";
import { isStill, pageNow } from "./page-now";

type Moments = {
  /** The book was just finished. */
  open(moment: Moment & Required<Pick<Moment, "finished">>): void;
  /**
   * A book finished earlier, without the goal and what comes next. Opens once
   * the read is here, if the user is still where they asked for it.
   */
  edit(moment: Pick<Moment, "book" | "readingId">): Promise<void>;
};

const MomentContext = createContext<Moments | null>(null);

export function useFinishMoment() {
  const moments = useContext(MomentContext);
  if (!moments) throw new Error("useFinishMoment needs a FinishProvider");
  return moments;
}

/** `edit` for a button, which shows `opening` while the read is fetched. */
export function useEditRead() {
  const { edit } = useFinishMoment();
  const [opening, setOpening] = useState<string>();
  return {
    opening,
    edit: (moment: Pick<Moment, "book" | "readingId">) => {
      setOpening(moment.readingId);
      void edit(moment).finally(() => setOpening(undefined));
    },
  };
}

/** Holds the one window of a finished book, which outlives the page below. */
export function FinishProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation("finish");
  const queryClient = useQueryClient();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const [moment, setMoment] = useState<Moment>();
  /** Notes that could not be saved, by read: they stand in its next window. */
  const drafts = useRef(new Map<string, string>());
  const asked = useRef(0);

  // Always the same, so that whoever waits for an answer can still call it.
  const latest = useRef<Moments>(null);
  latest.current = {
    open: setMoment,
    edit: async ({ book, readingId }) => {
      const at = pageNow();
      asked.current += 1;
      const press = asked.current;
      const query = myReadingQuery(book.id);
      const find = (state?: MyReading) =>
        [state?.current, ...(state?.earlier ?? [])].find(
          (read) => read?.id === readingId,
        );
      try {
        let state = queryClient.getQueryData(query.queryKey);
        if (!find(state)) {
          state = await queryClient.fetchQuery({
            ...query,
            staleTime: 0,
            retry: false,
            // Offline it fails instead of waiting to open much later.
            networkMode: "always",
          });
        }
        const read = find(state);
        if (!read) throw new Error("reading_gone");
        if (press !== asked.current || !isStill(at)) return;
        setMoment({
          book,
          readingId,
          read,
          borrowedFrom: state?.borrowedFrom ?? null,
        });
      } catch (error) {
        toast({
          message: t("openFailed", {
            title: book.title,
            reason: errorMessage(error as Error),
          }),
          tone: "error",
        });
      }
    },
  };
  const moments = useMemo<Moments>(
    () => ({
      open: (next) => latest.current?.open(next),
      edit: async (next) => latest.current?.edit(next),
    }),
    [],
  );

  return (
    <MomentContext value={moments}>
      {children}
      {moment && (
        <FinishMoment
          key={moment.readingId}
          moment={moment}
          draft={drafts.current.get(moment.readingId)}
          keepDraft={(draft) => {
            if (draft === undefined) drafts.current.delete(moment.readingId);
            else drafts.current.set(moment.readingId, draft);
          }}
          // Only its own: a late answer must not close the next one.
          onClose={() =>
            setMoment((open) => (open === moment ? undefined : open))
          }
          onReopen={() => setMoment({ ...moment })}
        />
      )}
    </MomentContext>
  );
}

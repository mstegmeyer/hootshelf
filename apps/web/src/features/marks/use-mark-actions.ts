import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { queryKeys } from "../../lib/query-keys";
import { randomId } from "../../lib/random-id";
import type { Mark } from "./marks";

export type NewMark = Pick<
  Mark,
  "bookId" | "format" | "locator" | "time" | "duration"
>;

/**
 * Setting, removing and noting bookmarks. The list shows the change at once,
 * and the server's answer or a failure corrects it.
 */
export function useMarkActions(onAddNote: (mark: Mark) => void) {
  const { t } = useTranslation(["marks", "common"]);
  const toast = useToast();
  const client = useQueryClient();

  const change = useCallback(
    (bookId: string, to: (marks: Mark[]) => Mark[]) =>
      client.setQueryData<Mark[]>(queryKeys.marks.book(bookId), (marks) =>
        to(marks ?? []),
      ),
    [client],
  );

  /** Sends a change; a failed one is taken back and can be tried again. */
  const send = useCallback(
    async (bookId: string, request: () => Promise<unknown>) => {
      try {
        await request();
      } catch {
        toast({
          message: t("marks:failed"),
          actions: [
            {
              label: t("common:errors.retry"),
              onClick: () => void send(bookId, request),
            },
          ],
        });
      }
      await client.invalidateQueries({
        queryKey: queryKeys.marks.book(bookId),
      });
    },
    [client, t, toast],
  );

  const write = useCallback(
    // `note` left out keeps the one the server has.
    (mark: Mark, note: Mark["note"] | undefined) => {
      change(mark.bookId, (marks) => [
        ...marks.filter((m) => m.id !== mark.id),
        mark,
      ]);
      const { id, bookId, format, locator, time, duration, found } = mark;
      return send(bookId, () =>
        unwrap(
          api.marks[":id"].$put({
            param: { id },
            json: {
              bookId,
              format,
              locator,
              time,
              duration,
              note,
              ...(!found && { found }),
            },
          }),
        ),
      );
    },
    [change, send],
  );

  const put = useCallback((mark: Mark) => write(mark, mark.note), [write]);

  const offerNote = useCallback(
    (mark: Mark) =>
      toast({
        message: t("marks:added"),
        actions: [
          { label: t("marks:addNote"), onClick: () => onAddNote(mark) },
        ],
      }),
    [onAddNote, t, toast],
  );

  const add = useCallback(
    (input: NewMark) => {
      const now = Date.now();
      const mark: Mark = {
        ...input,
        id: randomId(),
        fileId: null,
        kind: "bookmark",
        colour: null,
        shared: false,
        note: null,
        found: true,
        createdAt: now,
        updatedAt: now,
      };
      offerNote(mark);
      // A repeat must not clear a note written since.
      void write(mark, undefined);
      return mark;
    },
    [offerNote, write],
  );

  const remove = useCallback(
    (mark: Mark) => {
      change(mark.bookId, (marks) => marks.filter((m) => m.id !== mark.id));
      toast({
        message: t("marks:removed"),
        actions: [{ label: t("marks:undo"), onClick: () => void put(mark) }],
      });
      void send(mark.bookId, () =>
        unwrap(api.marks[":id"].$delete({ param: { id: mark.id } })),
      );
    },
    [change, put, send, t, toast],
  );

  return { add, remove, put, offerNote };
}

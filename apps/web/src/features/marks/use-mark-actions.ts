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

  const put = useCallback(
    (mark: Mark) => {
      change(mark.bookId, (marks) => [
        ...marks.filter((m) => m.id !== mark.id),
        mark,
      ]);
      const { id, bookId, format, locator, time, duration, note, found } = mark;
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

  const add = useCallback(
    (input: NewMark) => {
      const now = Date.now();
      const mark: Mark = {
        ...input,
        id: randomId(),
        fileId: null,
        note: null,
        found: true,
        createdAt: now,
        updatedAt: now,
      };
      toast({
        message: t("marks:added"),
        actions: [
          { label: t("marks:addNote"), onClick: () => onAddNote(mark) },
        ],
      });
      void put(mark);
      return mark;
    },
    [onAddNote, put, t, toast],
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

  return { add, remove, put };
}

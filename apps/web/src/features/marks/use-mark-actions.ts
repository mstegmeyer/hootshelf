import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { outlivesPage } from "../../lib/page-left";
import { queryKeys } from "../../lib/query-keys";
import { randomId } from "../../lib/random-id";
import type { Mark } from "./marks";

export type NewMark = Pick<
  Mark,
  "bookId" | "format" | "locator" | "time" | "duration"
>;

export type NewHighlight = Pick<Mark, "bookId" | "locator" | "note"> & {
  colour: NonNullable<Mark["colour"]>;
};

// Left out, the server keeps what it has.
type Sent = { note?: Mark["note"]; shared?: boolean };

const draft = (): Pick<
  Mark,
  "id" | "fileId" | "shared" | "found" | "createdAt" | "updatedAt"
> => {
  const now = Date.now();
  return {
    id: randomId(),
    fileId: null,
    shared: false,
    found: true,
    createdAt: now,
    updatedAt: now,
  };
};

const sending = new Map<string, Promise<unknown>>();
/** Removed here: a note typed before must not bring it back. */
const removed = new Set<string>();

/** One mark's requests reach the server in the order they were made. */
const inTurn = (id: string, request: () => Promise<unknown>) => {
  const before = sending.get(id);
  const next = before ? before.catch(() => {}).then(request) : request();
  sending.set(id, next);
  const done = () => {
    if (sending.get(id) === next) sending.delete(id);
  };
  next.then(done, done);
  return next;
};

/**
 * Setting, removing and changing bookmarks and highlights. The list shows the
 * change at once, and the server's answer or a failure corrects it.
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

  const show = useCallback(
    (mark: Mark) =>
      change(mark.bookId, (marks) => [
        ...marks.filter((m) => m.id !== mark.id),
        mark,
      ]),
    [change],
  );

  const hide = useCallback(
    (mark: Mark) =>
      change(mark.bookId, (marks) => marks.filter((m) => m.id !== mark.id)),
    [change],
  );

  /** The mark as it is shown now, which may be newer than the caller's. */
  const latest = useCallback(
    (mark: Mark) =>
      client
        .getQueryData<Mark[]>(queryKeys.marks.book(mark.bookId))
        ?.find((m) => m.id === mark.id) ?? mark,
    [client],
  );

  const refresh = useCallback(
    async (bookId: string) => {
      await client.invalidateQueries({
        queryKey: queryKeys.marks.book(bookId),
      });
      await client.invalidateQueries({
        queryKey: queryKeys.marks.shared(bookId),
      });
    },
    [client],
  );

  /** Sends a change; a failed one is taken back and can be tried again. */
  const send = useCallback(
    async (mark: Mark, request: () => Promise<unknown>) => {
      try {
        await inTurn(mark.id, request);
      } catch {
        toast({
          message: t(
            mark.kind === "highlight" ? "marks:saveFailed" : "marks:failed",
          ),
          actions: [
            {
              label: t("common:errors.retry"),
              onClick: () => void send(mark, request),
            },
          ],
        });
      }
      await refresh(mark.bookId);
    },
    [refresh, t, toast],
  );

  const request = useCallback((mark: Mark, { note, shared }: Sent) => {
    const { id, bookId, format, locator, time, duration, found } = mark;
    return unwrap(
      api.marks[":id"].$put(
        {
          param: { id },
          json: {
            bookId,
            format,
            locator,
            time,
            duration,
            note,
            ...(!found && { found }),
            ...(mark.kind === "highlight" && {
              kind: mark.kind,
              colour: mark.colour,
              shared,
            }),
          },
        },
        outlivesPage,
      ),
    );
  }, []);

  const erase = useCallback(
    (mark: Mark) =>
      unwrap(api.marks[":id"].$delete({ param: { id: mark.id } })),
    [],
  );

  const write = useCallback(
    (mark: Mark, sent: Sent) => {
      show(mark);
      return send(mark, () => request(mark, sent));
    },
    [request, send, show],
  );

  /** Saves a note typed on the card, and says when it could not. */
  const saveNote = useCallback(
    async (mark: Mark, note: string | null) => {
      if (removed.has(mark.id)) return;
      const next = { ...latest(mark), note };
      show(next);
      try {
        await inTurn(mark.id, () => request(next, { note }));
      } finally {
        // A failure brings the old note back.
        void refresh(mark.bookId);
      }
    },
    [latest, refresh, request, show],
  );

  /** Saves a new note or colour. */
  const edit = useCallback(
    (mark: Mark) => write(mark, { note: mark.note }),
    [write],
  );

  /** A note may be being typed, which an older one must not overwrite. */
  const recolour = useCallback(
    (mark: Mark) => write({ ...latest(mark), colour: mark.colour }, {}),
    [latest, write],
  );

  const share = useCallback(
    (mark: Mark, shared: boolean) =>
      write({ ...latest(mark), shared }, { shared }),
    [latest, write],
  );

  /** Brings a removed one back as it was. */
  const restore = useCallback(
    (mark: Mark) => {
      removed.delete(mark.id);
      return write(mark, { note: mark.note, shared: mark.shared });
    },
    [write],
  );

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
    (input: NewMark, { quiet = false } = {}) => {
      const mark: Mark = {
        ...input,
        ...draft(),
        kind: "bookmark",
        colour: null,
        note: null,
      };
      // Quiet where the page itself says so and offers the note.
      if (!quiet) offerNote(mark);
      // A repeat must not clear a note written since.
      void write(mark, {});
      return mark;
    },
    [offerNote, write],
  );

  /**
   * Sets a highlight. Those it takes the place of go, with their sharing, and
   * can be brought back.
   */
  const highlight = useCallback(
    (input: NewHighlight, replaced: readonly Mark[] = []) => {
      const mark: Mark = {
        ...input,
        ...draft(),
        kind: "highlight",
        format: "epub",
        time: null,
        duration: null,
      };
      for (const old of replaced) hide(old);
      show(mark);
      // The new one first: a failure in between leaves too many, not too few.
      const sent = send(mark, async () => {
        await request(mark, { note: mark.note });
        for (const old of replaced) await erase(old);
      });
      if (replaced.length > 0) {
        toast({
          message: t(
            replaced.some((old) => old.shared)
              ? "marks:extendedUnshared"
              : "marks:extended",
          ),
          actions: [
            {
              label: t("marks:undo"),
              onClick: async () => {
                await sent;
                hide(mark);
                for (const old of replaced) show(old);
                void send(mark, async () => {
                  for (const old of replaced) {
                    await request(old, {
                      note: old.note,
                      shared: old.shared,
                    });
                  }
                  await erase(mark);
                });
              },
            },
          ],
        });
      }
      return mark;
    },
    [erase, hide, request, send, show, t, toast],
  );

  const remove = useCallback(
    (shown: Mark) => {
      // Undo brings back what was typed until now.
      const mark = latest(shown);
      removed.add(mark.id);
      hide(mark);
      toast({
        message: t(
          mark.kind === "highlight"
            ? "marks:highlightRemoved"
            : "marks:removed",
        ),
        actions: [
          { label: t("marks:undo"), onClick: () => void restore(mark) },
        ],
      });
      void send(mark, () => erase(mark));
    },
    [erase, hide, latest, restore, send, t, toast],
  );

  return {
    add,
    highlight,
    edit,
    recolour,
    saveNote,
    share,
    remove,
    offerNote,
  };
}

import { actionTimes } from "@hootshelf/core";
import {
  MutationObserver,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { isNotFoundError } from "../../lib/query-client";
import { invalidate, queryKeys } from "../../lib/query-keys";
import { useErrorMessage } from "../../lib/use-error-message";
import { locationsQuery } from "../locations/queries";
import { movedCopy, type ShelvesAnswer } from "./shelves";

export type Move = {
  bookId: string;
  copyId: string;
  title: string;
  from: string | null;
  to: string | null;
};

const mutationKey = ["move-copy"];

/**
 * Moves one copy: it stands in its new place at once, and the message has
 * "Undo". The moves of a copy reach the server in the order they were made.
 */
export function useMoveCopy() {
  const { t } = useTranslation("library");
  const queryClient = useQueryClient();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const { data: locations = [] } = useQuery(locationsQuery);
  /** What was asked last of each copy, and its message. */
  const latest = useRef(new Map<string, { close?: () => void }>());

  const show = async ({ copyId }: Move, locationId: string | null) => {
    const queryKey = queryKeys.library.allShelves();
    await queryClient.cancelQueries({ queryKey });
    queryClient.setQueriesData<ShelvesAnswer>({ queryKey }, (answer) =>
      answer ? movedCopy(answer, copyId, locationId) : answer,
    );
  };
  /** Asks again once no other move is on its way, which it would show undone. */
  const settle = async () => {
    if (queryClient.isMutating({ mutationKey }) === 0) {
      await invalidate(queryClient, "catalogue");
    }
  };
  const ask = (copyId: string) => {
    latest.current.get(copyId)?.close?.();
    const asked: { close?: () => void } = {};
    latest.current.set(copyId, asked);
    return asked;
  };
  const isLast = (copyId: string, asked: object) =>
    latest.current.get(copyId) === asked;
  const fail = (title: string, error: unknown) =>
    toast({
      message: t("shelves.moveFailed", {
        title,
        reason: errorMessage(error as Error),
      }),
      tone: "error",
    });

  const send = async (move: Move) => {
    const { bookId, copyId, to } = move;
    await show(move, to);
    await new MutationObserver(queryClient, {
      mutationKey,
      scope: { id: `copy:${copyId}` },
      mutationFn: () =>
        unwrap(
          api.books[":id"].copies[":copyId"].$patch({
            param: { id: bookId, copyId },
            json: { locationId: to },
          }),
        ),
    }).mutate();
  };

  const undo = async (move: Move) => {
    const { bookId, copyId, title, from, to } = move;
    const asked = ask(copyId);
    try {
      // It may have been moved or deleted elsewhere in the meantime.
      const book = await unwrap(
        api.books[":id"].$get({ param: { id: bookId } }),
      ).catch((error) => {
        if (!isNotFoundError(error)) throw error;
      });
      const copy = book?.copies.find(({ id }) => id === copyId);
      const places = await queryClient.fetchQuery({
        ...locationsQuery,
        staleTime: 0,
      });
      if (!isLast(copyId, asked)) return;
      const refusal =
        !copy || (copy.location?.id ?? null) !== to
          ? t("shelves.moveGone", { title })
          : from && !places.some(({ id }) => id === from)
            ? t("shelves.placeGone")
            : undefined;
      if (refusal) {
        toast({ message: refusal, tone: "error" });
      } else {
        await send({ ...move, from: to, to: from });
      }
    } catch (error) {
      fail(title, error);
    }
    await settle();
  };

  return async (move: Move) => {
    const { copyId, title, from, to } = move;
    const asked = ask(copyId);
    try {
      await send(move);
    } catch (error) {
      if (isLast(copyId, asked)) await show(move, from);
      fail(title, error);
      await settle();
      return;
    }
    await settle();
    if (!isLast(copyId, asked)) return;
    const place = locations.find(({ id }) => id === to);
    asked.close = toast({
      message: place
        ? t("shelves.movedTo", { title, place: place.path.join(", ") })
        : t("shelves.noPlaceNow", { title }),
      undo: { ms: actionTimes.undo, onClick: () => void undo(move) },
    });
  };
}

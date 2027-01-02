import { actionTimes, withAddId } from "@hootshelf/core";
import {
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FormError } from "../../components/ui/field";
import { PickerPopup } from "../../components/ui/picker";
import { Ring } from "../../components/ui/ring";
import { useToast } from "../../components/ui/toast";
import { ApiError, api, unwrap } from "../../lib/api";
import { cn } from "../../lib/cn";
import { useHeld } from "../../lib/held";
import { randomId } from "../../lib/random-id";
import { useErrorMessage } from "../../lib/use-error-message";
import { readLatest, rememberPlace } from "../locations/latest";
import { useCreatePlace } from "../locations/new-place";
import { PlaceList } from "../locations/place-list";
import { locationsQuery } from "../locations/queries";
import {
  type BookDetail,
  bookQuery,
  type CopyDetail,
  refreshCatalogue,
} from "./queries";

/** The tree with "Without a place" and the latest places, which also adds one. */
export function PlaceChooser({
  value,
  onChoose,
}: {
  /** Null is no place. */
  value: string | null;
  onChoose: (locationId: string | null) => void;
}) {
  const { t } = useTranslation("books");
  const { data: locations = [] } = useQuery(locationsQuery);
  const createPlace = useCreatePlace();
  const held = useHeld();
  // A place may be made long after "Add" was pressed: it counts only while
  // nothing else was chosen and the list is still open.
  const making = useRef<Promise<string>>(undefined);
  useEffect(
    () => () => {
      making.current = undefined;
    },
    [],
  );
  const choose = (id: string) => {
    making.current = undefined;
    onChoose(id || null);
  };
  return (
    <PlaceList
      label={t("copies.location")}
      places={locations.filter(({ id }) => !held.has(`place:${id}`))}
      chosen={value ?? ""}
      none={{ label: t("copies.noLocation") }}
      latest={readLatest()}
      onCreate={async (name, parentId) => {
        const made = createPlace(name, parentId);
        making.current = made;
        // Why it was refused is said by whoever makes it.
        const id = await made.catch(() => undefined);
        if (id && making.current === made) choose(id);
      }}
      onChoose={choose}
    />
  );
}

type Move = {
  bookId: string;
  copyId: string;
  to: string | null;
};

const moveKey = (copyId: string) => ["copy-place", copyId];

/** Where the copy stands as chosen, before the server has said so. */
export function useShownPlace(copy: CopyDetail) {
  const pending = useMutationState({
    filters: { mutationKey: moveKey(copy.id), status: "pending" },
    select: (mutation) => mutation.state.variables as Move,
  }).at(-1);
  const { data: locations = [] } = useQuery(locationsQuery);
  if (!pending) return copy.location;
  const chosen = locations.find(({ id }) => id === pending.to);
  return chosen ? { id: chosen.id, path: chosen.path } : null;
}

/**
 * The place of a copy as a button that opens the tree. A choice moves the copy
 * at once, and the button offers to take that back for a moment.
 */
export function CopyPlace({
  bookId,
  copy,
  label,
  className,
  children,
}: {
  bookId: string;
  copy: CopyDetail;
  /** Names the button, where what it shows does not say what it does. */
  label?: string;
  className?: string;
  children: ReactNode;
}) {
  const { t } = useTranslation(["books", "common"]);
  const queryClient = useQueryClient();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const shown = useShownPlace(copy);
  const [open, setOpen] = useState(false);
  const [offer, setOffer] = useState<{ from: string | null; to: string }>();
  const [refusal, setRefusal] = useState<string>();
  /** What a screen reader hears of the last move, also of the one taken back. */
  const [said, setSaid] = useState<string>();
  const isMounted = useRef(true);
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (!offer) return;
    const timer = setTimeout(() => {
      setOffer(undefined);
      setSaid(undefined);
    }, actionTimes.undo);
    return () => clearTimeout(timer);
  }, [offer]);

  const move = useMutation({
    mutationKey: moveKey(copy.id),
    // One request after the other, so that the last choice is the one kept.
    scope: { id: moveKey(copy.id).join(":") },
    networkMode: "always",
    mutationFn: ({ bookId, copyId, to }: Move) =>
      unwrap(
        api.books[":id"].copies[":copyId"].$patch({
          param: { id: bookId, copyId },
          json: { locationId: to },
        }),
      ),
    onSuccess: (book, { bookId, to }) => {
      rememberPlace(to);
      queryClient.setQueryData(bookQuery(bookId).queryKey, book);
      void refreshCatalogue(queryClient);
    },
    onError: (error) => {
      void refreshCatalogue(queryClient);
      if (!isMounted.current) {
        toast({ message: errorMessage(error), tone: "error" });
      }
    },
  });

  // From the cache: a place made just now is not in the last render yet.
  const nameOf = (id: string | null) =>
    queryClient
      .getQueryData(locationsQuery.queryKey)
      ?.find((place) => place.id === id)?.name ?? t("copies.noLocation");

  const send = (
    to: string | null,
    gone: "head.placeGone" | "head.oldPlaceGone",
    place: string,
  ) => {
    setRefusal(undefined);
    // Only the last call hears back, so an answer that was overtaken is silent.
    move.mutate(
      { bookId, copyId: copy.id, to },
      {
        onError: (error) => {
          setOffer(undefined);
          setSaid(undefined);
          // "Unknown location", the one thing the server can refuse here.
          const isGone =
            to !== null && error instanceof ApiError && error.status === 400;
          setRefusal(isGone ? t(gone, { place }) : errorMessage(error));
        },
      },
    );
  };

  const movedTo = (to: string | null) =>
    to ? t("head.moved", { place: nameOf(to) }) : t("head.movedNone");

  const choose = (to: string | null) => {
    setOpen(false);
    const from = shown?.id ?? null;
    if (to === from) return;
    setOffer({ from, to: movedTo(to) });
    setSaid(movedTo(to));
    send(to, "head.placeGone", nameOf(from));
  };

  return (
    <>
      <PickerPopup
        title={t("head.moveTitle")}
        open={open}
        onOpenChange={setOpen}
        trigger={
          <button
            type="button"
            data-place
            aria-label={offer ? undefined : label}
            // Prevented, the press does not open the tree.
            onClick={(event) => {
              if (!offer) return;
              event.preventDefault();
              // Safari does not focus a clicked button.
              event.currentTarget.focus();
              setOffer(undefined);
              setSaid(movedTo(offer.from));
              send(offer.from, "head.oldPlaceGone", nameOf(offer.from));
            }}
            className={cn(
              "inline-flex min-w-0 cursor-pointer items-center gap-1.5 rounded-md text-left touch:min-h-11",
              className,
            )}
          >
            {offer ? (
              <>
                <Ring phase="undo" ms={actionTimes.undo} />
                <span>{offer.to}</span>
                <span className="font-semibold underline underline-offset-2">
                  {t("common:action.undo")}
                </span>
              </>
            ) : (
              children
            )}
          </button>
        }
      >
        <PlaceChooser value={shown?.id ?? null} onChoose={choose} />
      </PickerPopup>
      {/* Read out only if it stood there before its words. */}
      <span role="status" className="sr-only">
        {said}
      </span>
      {refusal && (
        <span className="block basis-full">
          <FormError>{refusal}</FormError>
        </span>
      )}
    </>
  );
}

/** Makes a copy at a place, and says which one it is. */
export function useAddCopy(
  book: BookDetail,
  onAdded: (copy: CopyDetail) => void,
) {
  const queryClient = useQueryClient();
  const errorMessage = useErrorMessage();
  const toast = useToast();
  const add = useMutation({
    networkMode: "always",
    mutationFn: async (locationId: string | null) => {
      const before = new Set(book.copies.map((copy) => copy.id));
      const json = { locationId, format: null };
      const after = await withAddId(
        { bookId: book.id, ...json },
        randomId,
        (id) =>
          unwrap(
            api.books[":id"].copies.$post({
              param: { id: book.id },
              json: { ...json, id },
            }),
          ),
      );
      rememberPlace(locationId);
      queryClient.setQueryData(bookQuery(book.id).queryKey, after);
      void refreshCatalogue(queryClient);
      return after.copies.find((copy) => !before.has(copy.id));
    },
    onSuccess: (copy) => {
      if (copy) onAdded(copy);
    },
    onError: (error) => toast({ message: errorMessage(error), tone: "error" }),
  });
  return { add: add.mutate, isPending: add.isPending };
}

/** A new copy's place: the tree, out of whatever `trigger` is. */
export function NewCopyPlace({
  open,
  onOpenChange,
  trigger,
  onChoose,
  closeFocus,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: Parameters<typeof PickerPopup>[0]["trigger"];
  onChoose: (locationId: string | null) => void;
  closeFocus?: () => HTMLElement | null | undefined;
}) {
  const { t } = useTranslation("books");
  return (
    <PickerPopup
      title={t("head.moveTitle")}
      open={open}
      onOpenChange={onOpenChange}
      trigger={trigger}
      closeFocus={closeFocus}
    >
      <PlaceChooser
        value={null}
        onChoose={(id) => {
          onOpenChange(false);
          onChoose(id);
        }}
      />
    </PickerPopup>
  );
}

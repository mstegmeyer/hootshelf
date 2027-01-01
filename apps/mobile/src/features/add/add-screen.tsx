import { fold } from "@hootshelf/core";
import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import {
  type ComponentProps,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator } from "react-native";
import {
  getToAdd,
  isStillListed,
  removeToAdd,
  type ToAddEntry,
} from "../../data/to-add.ts";
import { localDb } from "../../local-db.ts";
import { useLocalData } from "../../use-local-data.ts";
import {
  lookupIsbn,
  searchCatalogues,
  useAddBook,
} from "../books/add-book-flow.ts";
import { KeepForLater } from "../scan/offline-isbn.tsx";
import { isShelving } from "../scan/pile-store.ts";
import { errorCode, Unreachable, useErrorMessage } from "../server/call.ts";
import { SecondaryButton, TextButton } from "../shell/form-controls.tsx";
import { Problem } from "../shell/problem.tsx";
import { AddCard } from "./add-card.tsx";
import { bookKey, isAdding, subscribeAdding } from "./adding.ts";
import { FileScreen } from "./file-screen.tsx";
import { initialOwnership } from "./initial-ownership.ts";
import { handedCandidate } from "./open-add-card.ts";
import { type AddParams, findParams, opens } from "./opens.ts";
import { Searching, Waiting } from "./waiting.tsx";

/**
 * `/add-book`: the card of a book handed over by `openAddCard` or looked up by
 * `lookupIsbn`, `title` or `entry`, a book of the "To add" list; `tab` "upload"
 * starts with a file, "manual" with a card to type into, as does `isbn`, which
 * no catalogue knew. `own` is "borrowed" for a book somebody lent us,
 * `locationId` the place to start with; a shelf check of it may have found
 * `lookupIsbn`. With nothing of all that, it is Find.
 */
export function AddScreen() {
  const params = useLocalSearchParams<AddParams>();
  const [handed] = useState(() =>
    params.card ? handedCandidate() : undefined,
  );
  // Read once: the entry leaves the list when its book is added.
  const [entry] = useState(
    () =>
      (params.entry && getToAdd(localDb, Number(params.entry))) || undefined,
  );
  const { own, locationId } = params;
  if (handed) {
    return <Card found={handed} own={own} locationId={locationId} />;
  }
  const shows = opens(params, entry?.isbn13);
  if (shows.kind === "file") return <FileScreen locationId={locationId} />;
  if (shows.kind === "lookup") return <LookedUp {...params} entry={entry} />;
  if (shows.kind === "find") return <ToFind own={own} />;
  return (
    <AddCard
      start={{ byHand: shows.values }}
      entry={entry}
      own={own}
      locationId={locationId}
    />
  );
}

/** The card, once the same book is not on its way any more. */
export function Card({
  found,
  ...props
}: Omit<ComponentProps<typeof AddCard>, "start"> & {
  found: NonNullable<ReturnType<typeof handedCandidate>>;
}) {
  const key = bookKey(found);
  const adding = useSyncExternalStore(subscribeAdding, () => isAdding(key));
  // Not for what this card sends itself, which is under way only later.
  const [waits] = useState(adding);
  const { entry, onClose } = props;
  const listed = useLocalData((db) => !entry || isStillListed(db, entry));
  // Settled once, when the wait ends: the card's own add takes the entry too.
  const [gone, setGone] = useState<boolean>();
  if (waits && !adding && gone === undefined) setGone(!listed);
  useEffect(() => {
    if (!gone) return;
    if (onClose) onClose();
    else router.back();
  }, [gone, onClose]);
  if ((waits && adding) || gone) {
    return (
      <Waiting>
        <ActivityIndicator accessibilityLabel={found.title} />
      </Waiting>
    );
  }
  return <AddCard {...props} start={{ candidate: found }} />;
}

function LookedUp({
  lookupIsbn: asked,
  title = "",
  own,
  locationId,
  entry,
}: Omit<AddParams, "entry"> & { entry?: ToAddEntry }) {
  const { t } = useTranslation("books");
  const isbn = entry?.isbn13 ?? asked;
  const found = useQuery({
    queryKey: ["add-card", isbn, title],
    queryFn: async () => {
      if (isbn) return lookupIsbn(isbn);
      const results = await searchCatalogues(title);
      return results.find((c) => fold(c.title) === fold(title)) ?? null;
    },
    retry: false,
    // What the household has of it changes with every add.
    gcTime: 0,
  });
  if (found.data) {
    return (
      <Card
        found={found.data}
        own={own}
        locationId={locationId}
        entry={entry}
        shelf={isbn && locationId ? { locationId, isbn13: isbn } : undefined}
      />
    );
  }
  const isShelf = !!isbn && !!locationId;
  const isAway = errorCode(found.error) === "metadata_unavailable";
  if (found.error && (entry || (isShelf && isAway))) {
    return (
      <Unfound
        entry={entry}
        isbn={isbn}
        locationId={locationId}
        error={found.error}
        onRetry={() => void found.refetch()}
      />
    );
  }
  const offline = isbn && found.error instanceof Unreachable;
  if (found.isPending || offline) {
    return (
      <Waiting>
        {offline ? (
          <Keep isbn13={isbn} own={own} locationId={locationId} />
        ) : (
          <Searching text={t("lookup.searching")} />
        )}
      </Waiting>
    );
  }
  // Several books may be meant by a title: Find lists them.
  if (!isbn) return <ToFind own={own} q={title} />;
  const code = errorCode(found.error);
  return (
    <AddCard
      start={{ byHand: { isbns: [isbn] } }}
      notice={
        code === "metadata_not_found"
          ? t("lookup.notFound")
          : t("lookup.unavailable")
      }
      own={own}
      locationId={locationId}
    />
  );
}

/**
 * A scan the card cannot be filled for: one of the "To add" list stays there
 * until added or discarded, one of a shelf check can be typed by hand.
 */
function Unfound({
  entry,
  isbn,
  locationId,
  error,
  onRetry,
}: {
  entry?: ToAddEntry;
  isbn?: string;
  locationId?: string;
  error: Error;
  onRetry: () => void;
}) {
  const { t } = useTranslation(["books", "scan"]);
  const errorMessage = useErrorMessage();
  const code = errorCode(error);
  const unknown = code === "metadata_not_found";
  return (
    <Waiting>
      <Problem
        text={
          unknown
            ? t("lookup.notFound")
            : code === "metadata_unavailable"
              ? t("lookup.unavailable")
              : errorMessage(error)
        }
      >
        {!unknown && (
          <SecondaryButton label={t("lookup.tryAgain")} onPress={onRetry} />
        )}
        {(unknown || !entry) && (
          <SecondaryButton
            label={t("scan:enterByHand")}
            onPress={() =>
              router.replace({
                pathname: "/add-book",
                params: entry
                  ? { entry: entry.seq, tab: "manual" }
                  : { isbn, locationId },
              })
            }
          />
        )}
        {entry && (
          <TextButton
            label={t("scan:toAdd.discard")}
            danger
            onPress={() => {
              // One that the pile is sending stays, as in its own menu.
              if (isShelving()) return;
              removeToAdd(localDb, entry.seq);
              router.back();
            }}
          />
        )}
      </Problem>
    </Waiting>
  );
}

/** Closes the modal for Find, which finds a book and adds a new one. */
export function ToFind({ own, q }: { own?: string; q?: string }) {
  useEffect(() => {
    if (router.canDismiss()) router.dismissAll();
    router.navigate({ pathname: "/find", params: findParams(own, q) });
  }, [own, q]);
  return null;
}

/** An ISBN can wait for the server on the "To add" list. */
function Keep({
  isbn13,
  own,
  locationId,
}: {
  isbn13: string;
  own?: string;
  locationId?: string;
}) {
  const { t } = useTranslation("find");
  const flow = useAddBook({
    initial: initialOwnership(own, locationId),
    onAdded: () => {},
  });
  return (
    <KeepForLater
      isbn13={isbn13}
      flow={flow}
      keepLabel={t("keep")}
      onDone={() => router.back()}
    />
  );
}

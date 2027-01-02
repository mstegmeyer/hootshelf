import {
  extraIsbns,
  hasReadingUnchanged,
  isCertainMatch,
  matchesToChoose,
  replacesExistingFile,
} from "@hootshelf/core";
import { router, Stack, useFocusEffect, useNavigation } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  BackHandler,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  type TextInputInstance,
  View,
} from "react-native";
import { listLocations } from "../../data/locations.ts";
import {
  getCheck,
  takeAsSame,
  unscannedBooks,
} from "../../data/shelf-check.ts";
import {
  isStillListed,
  keepToAdd,
  removeToAdd,
  type ToAddEntry,
} from "../../data/to-add.ts";
import { useFormat } from "../../format.ts";
import { localDb } from "../../local-db.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useToday } from "../../use-today.ts";
import {
  type BookMatch,
  type BookPayload,
  type Candidate,
  fromCandidate,
  rememberLocation,
  type Save,
  type Staged,
  useAddBook,
  useBookErrorMessage,
} from "../books/add-book-flow.ts";
import { countAdded } from "../books/added.ts";
import { BookCover } from "../books/book-cover.tsx";
import { useBookForm } from "../books/book-form.tsx";
import { useCoverChoice } from "../books/cover-choice.ts";
import { CoverPencil } from "../books/cover-pencil.tsx";
import { FormatRow } from "../books/ownership.tsx";
import { useChosenName } from "../contacts/person-picker.tsx";
import { GenreRow } from "../genres/genre-row.tsx";
import { toDestination } from "../scan/destination.ts";
import { isYours } from "../scan/pile-rules.ts";
import { isShelving, ownershipOf } from "../scan/pile-store.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { getSession, useSession } from "../session/session.ts";
import { usePlaceName } from "../shelf-check/row-place.tsx";
import { ActionButton, ActionReason } from "../shell/action-button.tsx";
import { Chevron } from "../shell/chevron.tsx";
import { feel } from "../shell/feel.ts";
import { Field, PrimaryButton, TextButton } from "../shell/form-controls.tsx";
import { useKeyboardTop } from "../shell/keyboard-top.ts";
import { readableColumn } from "../shell/layout.ts";
import { ModalScroll } from "../shell/modal-scroll.tsx";
import { useCloseWhileOpen } from "../shell/only-while-open.ts";
import { RefusalText, useSheetBottom } from "../shell/sheet.tsx";
import { showSnackbar } from "../shell/snackbar.tsx";
import { titleFont } from "../shell/title-font.ts";
import { Toolbar } from "../shell/toolbar";
import { useAction } from "../shell/use-action.ts";
import { refreshCopy, useServerReachable } from "../sync/refresh.ts";
import {
  addFileOnce,
  addOnce,
  bookKey,
  cardStanding,
  isAdding,
  sameFirst,
  withMade,
} from "./adding.ts";
import { ByHandHead, ByHandRest } from "./by-hand.tsx";
import { wrongFields } from "./by-hand-rules.ts";
import { EditionChoice } from "./edition-choice.tsx";
import { initialOwnership } from "./initial-ownership.ts";
import { useStandingWords } from "./standing-words.ts";
import { canTakeBack } from "./take-back.ts";
import { tellAdded } from "./tell-added.ts";
import { placeName, Whose } from "./whose.tsx";

const closingMs = 800;

/** Where a card starts: a found book, or what is known of one typed by hand. */
export type Start = { candidate: Candidate } | { byHand: Partial<BookPayload> };

/** The one card that adds a book. */
export function AddCard({
  start,
  file,
  own,
  locationId,
  entry,
  shelf,
  notice,
  onSend,
  onNotRight,
  onClose,
}: {
  start: Start;
  /** An e-book file the book is added with, instead of an ownership. */
  file?: Staged;
  /** "borrowed" starts with a book somebody lent us, "wishlist" with a wish. */
  own?: string;
  /** The place to start with instead of the last one used. */
  locationId?: string;
  /** A book of the "To add" list, which it leaves once added. */
  entry?: ToAddEntry;
  /** A shelf check of that place found the ISBN. */
  shelf?: { locationId: string; isbn13: string };
  /** Why this card is here in place of another. */
  notice?: string;
  /** Told what is on its way to the server. */
  onSend?: (sent: Promise<unknown>) => void;
  /** "Not the right book?" for what a file says. */
  onNotRight?: () => void;
  /** Where there may be no page to go back to. */
  onClose?: () => void;
}) {
  const styles = useThemed(themedStyles);
  const colors = useColors();
  const { t } = useTranslation([
    "add",
    "books",
    "common",
    "find",
    "scan",
    "shelf-check",
  ]);
  const errorMessage = useBookErrorMessage();
  const standingWords = useStandingWords();
  const today = useToday();
  const reachable = useServerReachable();
  const close = useCloseWhileOpen(onClose);
  const navigation = useNavigation();
  const keyboardTop = useKeyboardTop();
  const bottom = useSheetBottom();
  const format = useFormat();
  const userId = useSession().user?.id ?? "";
  const [candidate] = useState(() =>
    "candidate" in start
      ? withMade(localDb, userId, start.candidate)
      : undefined,
  );
  const byHand = "byHand" in start ? start.byHand : {};
  const form = useBookForm(byHand);
  const [untouched] = useState(form.values);
  const [untitled, setUntitled] = useState(false);

  const missing = useLocalData((db) =>
    shelf ? unscannedBooks(db, shelf.locationId) : [],
  );
  const likely = candidate ? matchesToChoose(candidate.matches) : [];
  const certain = likely.filter(
    (match) => candidate && isCertainMatch(candidate.title, match),
  );
  const { same, choices } = sameFirst(
    likely,
    candidate?.matches ?? [],
    missing.map(({ bookId }) => bookId),
  );
  const check = useLocalData((db) =>
    shelf ? getCheck(db, shelf.locationId) : null,
  );
  const placeOfCheck = usePlaceName({
    places: check?.places ?? [],
    scope: check?.scope ?? [],
  });
  const recordedAt = (bookId: string) => {
    const recorded = missing.find((each) => each.bookId === bookId);
    return recorded && placeOfCheck(recorded.locationId);
  };
  const unsure =
    same.length > 0 ||
    (likely.length > 0 && (certain.length !== 1 || likely.length > 1));
  const [chosen, setChosen] = useState(() => {
    if (same.length === 1) return same[0]?.book.id;
    return unsure ? undefined : (certain[0]?.book.id ?? null);
  });
  /** "It is another book" was said of the one a file goes with. */
  const [refused, setRefused] = useState(false);
  const asks = unsure || refused;
  const [unchosen, setUnchosen] = useState(false);
  const match = choices.find(({ book }) => book.id === chosen) ?? null;
  const takes = same.some(({ book }) => book.id === chosen) ? chosen : null;
  const standing = cardStanding(chosen, match, certain);
  const replaces =
    match !== null && file !== undefined && replacesExistingFile(match, file);

  const [open, setOpen] = useState(false);
  const [genreId, setGenreId] = useState(candidate?.genreId ?? null);
  const [series, setSeries] = useState(
    candidate?.series?.name ?? byHand.seriesName ?? "",
  );
  const [position, setPosition] = useState(
    String(candidate?.series?.position ?? byHand.seriesPosition ?? ""),
  );
  const [note, setNote] = useState("");
  const [reading, setReading] = useState(false);
  const coverChoice = useCoverChoice();
  /** The message for what was sent, whatever is chosen by the time it is in. */
  const sent = useRef("");
  const isShown = useRef(true);
  useEffect(() => {
    isShown.current = true;
    return () => {
      isShown.current = false;
    };
  }, []);

  const flow = useAddBook({
    initial: entry
      ? {
          ...ownershipOf(entry.destination),
          format:
            ownershipOf(entry.destination).format ?? candidate?.format ?? null,
        }
      : {
          ...initialOwnership(file ? undefined : own, locationId),
          format: candidate?.format ?? null,
        },
    ebook: file,
    onAdded: (added) => {
      // Not spoken here: the message with Undo says it.
      countAdded(added.message);
      if (entry) removeToAdd(localDb, entry.seq);
      const message =
        canTakeBack(added) || replaces ? sent.current : added.message;
      void tellAdded(
        added,
        added.statusNotSet ? t("added.noStatus", { message }) : message,
      );
      setTimeout(() => {
        if (navigation.isFocused()) close();
      }, closingMs);
    },
  });
  const { ownership } = flow;
  const person = useChosenName(ownership.person);
  const place = placeName(
    useLocalData(listLocations).find(({ id }) => id === ownership.locationId),
  );

  const words = (() => {
    const title =
      match?.book.title ?? candidate?.title ?? form.values.title.trim();
    if (file && replaces) {
      const format = file.format.toUpperCase();
      return {
        idle: t("books:upload.replace"),
        done: t("done.library"),
        added: t("books:upload.replaced", { format }),
      };
    }
    if (file) {
      return {
        idle: match ? t("books:duplicate.addToBook") : t("button.library"),
        done: t("done.library"),
        added: t("added.library", { title }),
      };
    }
    if (ownership.kind === "borrowed") {
      return {
        idle: person
          ? t("button.borrowed", { person })
          : t("button.borrowedNobody"),
        done: t("done.borrowed"),
        added: t("added.borrowed", { title, person: person ?? "" }),
      };
    }
    if (ownership.kind === "reading-list") {
      return {
        idle: t("button.wish"),
        done: t("done.wish"),
        added: t("added.wish", { title }),
      };
    }
    // Scanned for the shelf, though the household has it by now.
    if (
      entry &&
      match &&
      isYours(match, {
        ...toDestination(ownership),
        had: entry.destination.had,
      })
    ) {
      return {
        idle: t("whose.more"),
        done: t("done.library"),
        added: t("added.library", { title }),
      };
    }
    return place
      ? {
          idle: t("button.place", { place }),
          done: t("done.place", { place }),
          added: t("added.place", { title, place }),
        }
      : {
          idle: t("button.library"),
          done: t("done.library"),
          added: t("added.library", { title }),
        };
  })();

  const isNew = match === null;
  const canRead =
    ownership.kind !== "reading-list" && match?.reading?.status !== "reading";

  /** The book as it is to be made. */
  const payload = (): BookPayload => {
    const number = Number.parseFloat(position.replace(",", "."));
    const book = candidate
      ? { ...fromCandidate(candidate), genreId }
      : {
          ...form.payload(),
          coverUrl: byHand.coverUrl,
          sources: byHand.sources,
        };
    return {
      ...book,
      // The EPUB's own cover is used when the book is added without a URL.
      ...(file?.coverUrl && { coverUrl: undefined }),
      ...(series.trim() && {
        seriesName: series.trim(),
        seriesPosition: Number.isFinite(number) ? number : null,
      }),
    };
  };

  const add = useAction({
    run: () => {
      sent.current = words.added;
      const extras = {
        note: ownership.kind === "library" && !file ? note.trim() : "",
        startedOn: reading && canRead ? today : undefined,
      };
      const typed = form.payload();
      const looked = candidate ?? {
        title: typed.title,
        authors: typed.authors ?? [],
        isbn13: typed.isbns?.[0] ?? null,
      };
      const sendTo = (to: BookMatch | null | undefined) => {
        const request: Save = to
          ? {
              kind: "match",
              match: to,
              isbn13: candidate?.isbn13 ?? null,
              ...extras,
            }
          : {
              kind: "create",
              payload: payload(),
              cover: candidate && coverChoice.pickedFor(candidate),
              ...extras,
            };
        return flow.send(request);
      };
      const underWay = !file && isAdding(bookKey(looked));
      const sending = file
        ? addFileOnce(
            localDb,
            userId,
            looked,
            file.id,
            (made) => sendTo(match ?? made),
            refreshCopy,
          )
        : addOnce(bookKey(looked), () => sendTo(match), refreshCopy);
      // The pile sends this very book: nothing of this card's is sent.
      if (underWay) {
        sending.then(
          () => {
            if (navigation.isFocused()) close();
          },
          () => {},
        );
      }
      onSend?.(sending);
      // A card that is gone cannot say why it did not work.
      sending.catch((error: Error) => {
        if (isShown.current || getSession().user?.id !== userId) return;
        showSnackbar({ message: errorMessage(error), tone: "error" });
      });
      return sending;
    },
    errorMessage,
  });

  /** An ISBN can wait for the server on the "To add" list. */
  const keeps = !reachable && !file && !!candidate?.isbn13;
  const titleField = useRef<TextInputInstance>(null);
  const ready = () => {
    if (!candidate && !form.complete) {
      const wrong = wrongFields(form.values);
      setUntitled(wrong.title);
      // Its words stand under the field, which may be folded.
      if (wrong.folded) setOpen(true);
      if (wrong.title) titleField.current?.focus();
      feel("failed");
      return false;
    }
    const edition = chosen !== undefined;
    setUnchosen(!edition);
    // Both are asked, so that each says what it misses.
    const whose = flow.ready();
    if (edition && whose) return true;
    feel("failed");
    return false;
  };
  /** The pile has added or dropped it meanwhile: there is nothing to do. */
  const isGone = () => {
    const gone = !!entry && !isStillListed(localDb, entry);
    if (gone) close();
    return gone;
  };
  const press = () => {
    if (!isGone() && ready()) add.press();
  };
  const keep = () => {
    if (isGone() || !flow.ready() || !candidate?.isbn13) return;
    keepToAdd(localDb, {
      isbn13: candidate.isbn13,
      destination: toDestination(ownership),
      scannedAt: Date.now(),
    });
    rememberLocation(ownership.locationId);
    if (entry) removeToAdd(localDb, entry.seq);
    const message = t("scan:offline.kept", { isbn: candidate.isbn13 });
    showSnackbar({ message });
    close();
  };

  const picked = candidate && coverChoice.pickedFor(candidate);
  const cover = candidate && (
    <BookCover
      id={match?.book.id ?? candidate.isbn13 ?? candidate.title}
      title={candidate.title}
      authors={candidate.authors}
      thumbnailUrl={match?.book.thumbnailUrl ?? null}
      coverUrl={picked || match ? null : file?.coverUrl}
      previewUrl={
        picked
          ? "file" in picked
            ? picked.file
            : picked.previewUrl
          : file?.coverUrl
            ? null
            : candidate.coverPreviewUrl
      }
      size="grid"
      width={120}
    />
  );
  const edition = [
    candidate?.publisher,
    candidate?.publishedYear,
    candidate?.pageCount && t("edition.pages", { count: candidate.pageCount }),
  ]
    .filter(Boolean)
    .join(", ");
  /** What typing would be lost by a swipe over the card. */
  const typed = !candidate && (form.values !== untouched || note !== "");

  // As the swipe: only "Cancel" drops what was typed.
  useFocusEffect(
    useCallback(() => {
      if (!typed) return;
      const held = BackHandler.addEventListener(
        "hardwareBackPress",
        () => true,
      );
      return () => held.remove();
    }, [typed]),
  );

  return (
    <>
      <Stack.Screen
        options={{ title: t("books:add.title"), gestureEnabled: !typed }}
      />
      <Toolbar placement="left">
        <Toolbar.Button onPress={onClose ?? (() => router.back())}>
          {t("common:form.cancel")}
        </Toolbar.Button>
      </Toolbar>
      <View style={styles.page}>
        <ModalScroll contentContainerStyle={styles.content}>
          {notice && <Text style={styles.edition}>{notice}</Text>}
          {candidate ? (
            <View style={styles.head}>
              {isNew ? (
                <CoverPencil
                  size="page"
                  onPress={() => coverChoice.choose(candidate, file?.coverUrl)}
                >
                  {cover}
                </CoverPencil>
              ) : (
                cover
              )}
              <Text style={styles.title} accessibilityRole="header">
                {candidate.title}
              </Text>
              <Text style={styles.authors}>{candidate.authors.join(", ")}</Text>
              {edition !== "" && <Text style={styles.edition}>{edition}</Text>}
              {standing && (
                <Text style={styles.standing}>{standingWords(standing)}</Text>
              )}
              {onNotRight && (
                <TextButton
                  label={t("books:lookup.notRight")}
                  onPress={onNotRight}
                />
              )}
            </View>
          ) : (
            <>
              {(file?.coverUrl || byHand.coverUrl) && (
                <View style={styles.head}>
                  <BookCover
                    id={form.values.isbns}
                    title={form.values.title}
                    authors={[]}
                    thumbnailUrl={null}
                    coverUrl={file?.coverUrl}
                    previewUrl={file?.coverUrl ? null : byHand.coverUrl}
                    size="grid"
                    width={120}
                  />
                </View>
              )}
              <ByHandHead form={form} titleRef={titleField} />
            </>
          )}
          {file && (
            <View style={styles.file}>
              <Text style={styles.fileText}>
                {match
                  ? t("file.goesWith", {
                      name: file.name,
                      title: match.book.title,
                    })
                  : t("books:upload.withFile", {
                      name: file.name,
                      size: format.fileSize(file.size),
                    })}
              </Text>
              {match && !asks && (
                <TextButton
                  label={t("edition.other")}
                  onPress={() => {
                    setRefused(true);
                    setChosen(null);
                  }}
                />
              )}
              {replaces && (
                <Text style={styles.fileText}>
                  {t("books:upload.replaceTitle", {
                    format: file.format.toUpperCase(),
                  })}
                  {". "}
                  {t("books:upload.replaceText")}
                </Text>
              )}
              {file.isProtected && (
                <Text style={styles.fileText}>
                  {t("books:upload.protected")}
                </Text>
              )}
            </View>
          )}
          {candidate && asks && (
            <EditionChoice
              candidate={candidate}
              matches={choices}
              value={chosen}
              recordedAt={recordedAt}
              onChoose={(id) => {
                setChosen(id);
                setUnchosen(false);
              }}
            />
          )}
          {!file && !takes && (
            <Whose
              value={ownership}
              onChange={flow.setOwnership}
              missing={flow.personMissing}
              oneMore={(match?.copies.length ?? 0) > 0}
            />
          )}
          <View style={[styles.more, takes && styles.gone]}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: open }}
              onPress={() => setOpen(!open)}
              style={styles.moreHeading}
            >
              <Text style={styles.moreTitle}>{t("more.title")}</Text>
              <Chevron direction={open ? "down" : "right"} />
            </Pressable>
            {open && (
              <>
                {ownership.kind === "library" && !file && (
                  <FormatRow
                    value={ownership.format}
                    onChange={(format) =>
                      flow.setOwnership({ ...ownership, format })
                    }
                  />
                )}
                {!candidate && <ByHandRest form={form} />}
                {isNew && (
                  <>
                    {candidate && (
                      <GenreRow value={genreId} onChange={setGenreId} />
                    )}
                    <Field
                      label={t("more.series")}
                      value={series}
                      onChangeText={setSeries}
                      maxLength={200}
                    />
                    <Field
                      label={t("more.position")}
                      value={position}
                      onChangeText={setPosition}
                      keyboardType="decimal-pad"
                    />
                  </>
                )}
                {canRead && (
                  <View style={styles.switchRow}>
                    <Text style={styles.switchName}>{t("more.reading")}</Text>
                    <Switch
                      accessibilityLabel={t("more.reading")}
                      value={reading}
                      onValueChange={setReading}
                      trackColor={{ true: colors.accent }}
                    />
                  </View>
                )}
                {ownership.kind === "library" && !file && (
                  <Field
                    label={t("books:copies.note")}
                    value={note}
                    onChangeText={setNote}
                    maxLength={500}
                  />
                )}
              </>
            )}
          </View>
          {hasReadingUnchanged(match, ownership, file) &&
            match &&
            extraIsbns(match, candidate?.isbn13 ?? null) === null && (
              <Text style={styles.edition}>
                {t("books:duplicate.readingUnchanged")}
              </Text>
            )}
        </ModalScroll>
        <View
          style={[
            styles.footer,
            { paddingBottom: keyboardTop > 0 ? keyboardTop + 8 : bottom + 12 },
          ]}
        >
          <RefusalText
            message={
              untitled && form.values.title.trim() === ""
                ? t("byHand.noTitle")
                : null
            }
          />
          <RefusalText message={unchosen ? t("edition.choose") : null} />
          <RefusalText
            message={flow.personMissing ? t("books:add.choosePerson") : null}
          />
          {shelf && takes ? (
            <PrimaryButton
              label={t("shelf-check:isThis")}
              onPress={() => {
                takeAsSame(localDb, shelf.locationId, shelf.isbn13, takes);
                close();
              }}
            />
          ) : keeps ? (
            <PrimaryButton label={t("find:keep")} onPress={keep} />
          ) : (
            <>
              <ActionButton
                wide
                action={{ ...add, press }}
                words={{ idle: words.idle, done: words.done }}
              />
              <ActionReason action={add} />
              {!reachable && <NeedsServerHint />}
            </>
          )}
          {entry && (
            <TextButton
              label={t("scan:toAdd.discard")}
              danger
              onPress={() => {
                // One that the pile is sending stays, as in its own menu.
                if (!isShelving() && !isGone()) {
                  removeToAdd(localDb, entry.seq);
                  close();
                }
              }}
            />
          )}
        </View>
      </View>
    </>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    page: { flex: 1 },
    content: { padding: 16, gap: 16, ...readableColumn },
    footer: {
      ...readableColumn,
      gap: 8,
      paddingTop: 10,
      paddingHorizontal: 16,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    head: { alignItems: "center", gap: 4 },
    title: {
      ...titleFont,
      fontSize: 22,
      lineHeight: 28,
      marginTop: 8,
      textAlign: "center",
      color: colors.ink,
    },
    authors: {
      fontSize: 15,
      lineHeight: 20,
      textAlign: "center",
      color: colors.ink,
    },
    edition: {
      fontSize: 13,
      lineHeight: 18,
      textAlign: "center",
      color: colors.inkMuted,
    },
    standing: {
      fontSize: 14,
      lineHeight: 20,
      marginTop: 4,
      fontWeight: "600",
      textAlign: "center",
      color: colors.ink,
    },
    file: { gap: 6, alignItems: "flex-start" },
    fileText: { fontSize: 14, lineHeight: 20, color: colors.ink },
    more: { gap: 12 },
    gone: { display: "none" },
    moreHeading: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      minHeight: 44,
    },
    moreTitle: {
      fontSize: 15,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
    },
    switchRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minHeight: 44,
    },
    switchName: { flex: 1, fontSize: 15, lineHeight: 20, color: colors.ink },
  }),
);

import {
  extraIsbns,
  hasReadingUnchanged,
  isCertainMatch,
  matchesToChoose,
} from "@hootshelf/core";
import { router, Stack, useNavigation } from "expo-router";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { listLocations } from "../../data/locations.ts";
import { keepToAdd } from "../../data/to-add.ts";
import { localDb } from "../../local-db.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useToday } from "../../use-today.ts";
import {
  type Candidate,
  fromCandidate,
  rememberLocation,
  type Save,
  useAddBook,
  useBookErrorMessage,
} from "../books/add-book-flow.ts";
import { countAdded } from "../books/added.ts";
import { BookCover } from "../books/book-cover.tsx";
import { useCoverChoice } from "../books/cover-choice.ts";
import { CoverPencil } from "../books/cover-pencil.tsx";
import { FormatRow } from "../books/ownership.tsx";
import { useChosenName } from "../contacts/person-picker.tsx";
import { GenreRow } from "../genres/genre-row.tsx";
import { toDestination } from "../scan/destination.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { useSession } from "../session/session.ts";
import { ActionButton, ActionReason } from "../shell/action-button.tsx";
import { Chevron } from "../shell/chevron.tsx";
import { feel } from "../shell/feel.ts";
import { Field, PrimaryButton } from "../shell/form-controls.tsx";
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
import { addOnce, bookKey, cardStanding, withMade } from "./adding.ts";
import { EditionChoice } from "./edition-choice.tsx";
import { initialOwnership } from "./initial-ownership.ts";
import { useStandingWords } from "./standing-words.ts";
import { canTakeBack } from "./take-back.ts";
import { tellAdded } from "./tell-added.ts";
import { placeName, Whose } from "./whose.tsx";

const closingMs = 800;

/** The one card that adds a book the catalogues know. */
export function AddCard({
  found,
  own,
  locationId,
}: {
  found: Candidate;
  /** "borrowed" starts with a book somebody lent us. */
  own?: string;
  /** The place to start with instead of the last one used. */
  locationId?: string;
}) {
  const styles = useThemed(themedStyles);
  const colors = useColors();
  const { t } = useTranslation(["add", "books", "common", "find", "scan"]);
  const errorMessage = useBookErrorMessage();
  const standingWords = useStandingWords();
  const today = useToday();
  const reachable = useServerReachable();
  const close = useCloseWhileOpen();
  const navigation = useNavigation();
  const keyboardTop = useKeyboardTop();
  const bottom = useSheetBottom();
  const userId = useSession().user?.id ?? "";
  const [candidate] = useState(() => withMade(localDb, userId, found));

  const choices = matchesToChoose(candidate.matches);
  const certain = choices.filter((match) =>
    isCertainMatch(candidate.title, match),
  );
  const asks =
    choices.length > 0 && (certain.length !== 1 || choices.length > 1);
  const [chosen, setChosen] = useState(
    asks ? undefined : (certain[0]?.book.id ?? null),
  );
  const [unchosen, setUnchosen] = useState(false);
  const match = choices.find(({ book }) => book.id === chosen) ?? null;
  const standing = cardStanding(chosen, match, choices, certain);

  const [open, setOpen] = useState(false);
  const [genreId, setGenreId] = useState(candidate.genreId);
  const [series, setSeries] = useState(candidate.series?.name ?? "");
  const [position, setPosition] = useState(
    String(candidate.series?.position ?? ""),
  );
  const [note, setNote] = useState("");
  const [reading, setReading] = useState(false);
  const coverChoice = useCoverChoice();
  /** The message for what was sent, whatever is chosen by the time it is in. */
  const sent = useRef("");

  const flow = useAddBook({
    initial: { ...initialOwnership(own, locationId), format: candidate.format },
    onAdded: (added) => {
      // Not spoken here: the message with Undo says it.
      countAdded(added.message);
      const message = canTakeBack(added) ? sent.current : added.message;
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
    const { title } = match?.book ?? candidate;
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

  const add = useAction({
    run: () => {
      sent.current = words.added;
      const extras = {
        note: ownership.kind === "library" ? note.trim() : "",
        startedOn: reading && canRead ? today : undefined,
      };
      const number = Number.parseFloat(position.replace(",", "."));
      const request: Save = match
        ? { kind: "match", match, isbn13: candidate.isbn13, ...extras }
        : {
            kind: "create",
            payload: {
              ...fromCandidate(candidate),
              genreId,
              ...(series.trim() && {
                seriesName: series.trim(),
                seriesPosition: Number.isFinite(number) ? number : null,
              }),
            },
            cover: coverChoice.pickedFor(candidate),
            ...extras,
          };
      return addOnce(bookKey(candidate), () => flow.send(request), refreshCopy);
    },
    errorMessage,
  });

  /** An ISBN can wait for the server on the "To add" list. */
  const keeps = !reachable && candidate.isbn13 !== null;
  const ready = () => {
    const edition = chosen !== undefined;
    setUnchosen(!edition);
    // Both are asked, so that each says what it misses.
    const whose = flow.ready();
    if (edition && whose) return true;
    feel("failed");
    return false;
  };
  const press = () => {
    if (ready()) add.press();
  };
  const keep = () => {
    if (!flow.ready() || candidate.isbn13 === null) return;
    keepToAdd(localDb, {
      isbn13: candidate.isbn13,
      destination: toDestination(ownership),
      scannedAt: Date.now(),
    });
    rememberLocation(ownership.locationId);
    const message = t("scan:offline.kept", { isbn: candidate.isbn13 });
    showSnackbar({ message });
    close();
  };

  const picked = coverChoice.pickedFor(candidate);
  const cover = (
    <BookCover
      id={match?.book.id ?? candidate.isbn13 ?? candidate.title}
      title={candidate.title}
      authors={candidate.authors}
      thumbnailUrl={match?.book.thumbnailUrl ?? null}
      previewUrl={
        !picked
          ? candidate.coverPreviewUrl
          : "file" in picked
            ? picked.file
            : picked.previewUrl
      }
      size="grid"
      width={120}
    />
  );
  const edition = [
    candidate.publisher,
    candidate.publishedYear,
    candidate.pageCount && t("edition.pages", { count: candidate.pageCount }),
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <>
      <Stack.Screen options={{ title: t("books:add.title") }} />
      <Toolbar placement="left">
        <Toolbar.Button onPress={() => router.back()}>
          {t("common:form.cancel")}
        </Toolbar.Button>
      </Toolbar>
      <View style={styles.page}>
        <ModalScroll contentContainerStyle={styles.content}>
          <View style={styles.head}>
            {isNew ? (
              <CoverPencil
                size="page"
                onPress={() => coverChoice.choose(candidate)}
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
          </View>
          {asks && (
            <EditionChoice
              candidate={candidate}
              matches={choices}
              value={chosen}
              onChoose={(id) => {
                setChosen(id);
                setUnchosen(false);
              }}
            />
          )}
          <Whose
            value={ownership}
            onChange={flow.setOwnership}
            missing={flow.personMissing}
            oneMore={(match?.copies.length ?? 0) > 0}
          />
          <View style={styles.more}>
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
                {ownership.kind === "library" && (
                  <FormatRow
                    value={ownership.format}
                    onChange={(format) =>
                      flow.setOwnership({ ...ownership, format })
                    }
                  />
                )}
                {isNew && (
                  <>
                    <GenreRow value={genreId} onChange={setGenreId} />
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
                {ownership.kind === "library" && (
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
          {hasReadingUnchanged(match, ownership, undefined) &&
            match &&
            extraIsbns(match, candidate.isbn13) === null && (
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
          <RefusalText message={unchosen ? t("edition.choose") : null} />
          <RefusalText
            message={flow.personMissing ? t("books:add.choosePerson") : null}
          />
          {keeps ? (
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
    more: { gap: 12 },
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

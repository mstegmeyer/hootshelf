import { audiobookOnly, isSameDay } from "@hootshelf/core";
import { Link, router } from "expo-router";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { BookDetail } from "../../data/library.ts";
import { useFormat } from "../../format.ts";
import { lightColors } from "../../theme.ts";
import { useColors } from "../../use-colors.ts";
import { useToday } from "../../use-today.ts";
import { SavedLine } from "../finish/choices.tsx";
import { useStartDay } from "../finish/start-day.tsx";
import {
  showNarratorInLibrary,
  showSeriesInLibrary,
} from "../library/library-query.ts";
import type { BookStatus } from "../reading/book-reading.tsx";
import { PageEdge } from "../reading/page-edge.tsx";
import { useReadingRefusal } from "../reading/refusal.ts";
import { openLibrary } from "../shell/chosen-book.ts";
import { DateChip } from "../shell/date-chip.tsx";
import { pageMargin } from "../shell/layout.ts";
import { roomColors } from "../shell/room.ts";
import { RefusalText } from "../shell/sheet.tsx";
import { titleFont } from "../shell/title-font.ts";
import { useServerReachable } from "../sync/refresh.ts";
import { BookCover } from "./book-cover.tsx";
import { CoverPencil } from "./cover-pencil.tsx";
import { HeadButtons } from "./head-buttons.tsx";
import { useIsLeaving } from "./hold-removal.ts";
import { HouseholdFaces } from "./household-faces.tsx";
import { PlacePill } from "./place-pill.tsx";
import { StatusPill } from "./status-pill.tsx";

/**
 * The head of a book's page in the colour of its cover: what the book is,
 * where it stands, your status and the next thing to do. Its text is white in
 * both appearances.
 */
export function BookHead({
  book,
  status,
  room,
  onShowHousehold,
  onShowCopies,
}: {
  book: BookDetail;
  status: BookStatus;
  room: string;
  onShowHousehold: () => void;
  onShowCopies: () => void;
}) {
  const colors = useColors();
  const reachable = useServerReachable();
  const isLeaving = useIsLeaving(book);
  const { t } = useTranslation(["books", "series"]);
  const refusalMessage = useReadingRefusal();
  const { shown, isBookHeld, refusal } = status;

  return (
    <View style={styles.head}>
      <CoverPencil
        size="page"
        disabled={!reachable || isLeaving}
        onPress={() =>
          // The page above the sheet takes touches: a second press opens no
          // second sheet.
          router.navigate({
            pathname: "/choose-cover",
            params: { bookId: book.id },
          })
        }
      >
        {/* Where the cover of the list grows to. */}
        <Link.AppleZoomTarget>
          <BookCover
            id={book.id}
            title={book.title}
            authors={book.authors}
            thumbnailUrl={book.thumbnailUrl}
            coverUrl={book.coverUrl}
            size="page"
            width={164}
          />
        </Link.AppleZoomTarget>
      </CoverPencil>
      <View style={styles.names}>
        <Text style={styles.title} accessibilityRole="header">
          {book.title}
        </Text>
        {book.subtitle && <Text style={styles.by}>{book.subtitle}</Text>}
        <Text style={styles.by}>{book.authors.join(", ")}</Text>
        {book.narrators.length > 0 && (
          <View style={styles.links}>
            <Text style={styles.small}>{t("page.readBy")}</Text>
            {book.narrators.map((name) => (
              <TextLink
                key={name}
                label={name}
                onPress={() => {
                  showNarratorInLibrary(name);
                  openLibrary();
                }}
              />
            ))}
          </View>
        )}
        {book.series && (
          <TextLink
            label={
              book.series.position !== null
                ? `${t("head.next", { position: book.series.position })} · ${book.series.name}`
                : book.series.name
            }
            onPress={() => {
              if (book.series) showSeriesInLibrary(book.series.id);
              openLibrary();
            }}
          />
        )}
      </View>
      <HouseholdFaces bookId={book.id} onPress={onShowHousehold} />
      <View style={styles.pills}>
        <PlacePill
          book={book}
          borrowedFrom={status.data?.borrowedFrom ?? null}
          onShowCopies={onShowCopies}
        />
        <StatusPill status={status} />
      </View>
      <StatusLine book={book} status={status} room={room} />
      {refusal && (
        <View style={[styles.refusal, { backgroundColor: colors.surface }]}>
          <RefusalText message={refusalMessage(refusal)} />
        </View>
      )}
      {shown?.status === "reading" && !isBookHeld && (
        <View style={styles.edge}>
          {/* Keyed, as a pane shows one book after the other. */}
          <PageEdge
            key={book.id}
            book={book}
            page={shown.page}
            time={shown.time}
            timeOnly={audiobookOnly(book)}
            room={room}
          />
        </View>
      )}
      <HeadButtons book={book} status={status} room={room} />
    </View>
  );
}

function TextLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="link"
      hitSlop={{ top: 12, bottom: 12 }}
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <Text style={[styles.small, styles.link]}>{label}</Text>
    </Pressable>
  );
}

/** What the status says about itself, under the pills. */
function StatusLine({
  book,
  status: { shown, isBookHeld },
  room,
}: {
  book: BookDetail;
  status: BookStatus;
  room: string;
}) {
  const { t } = useTranslation("reading");
  const format = useFormat();
  const today = useToday();

  if (shown?.status === "want") {
    return (
      <Text style={styles.line}>
        {t("book.wantSince", { date: format.date(shown.createdAt) })}
      </Text>
    );
  }
  if (shown?.status === "abandoned" && shown.endedOn) {
    return (
      <Text style={styles.line}>
        {isSameDay(shown.endedOn, today)
          ? t("book.stoppedToday")
          : t("book.stoppedOn", { date: format.day(shown.endedOn) })}
      </Text>
    );
  }
  if (shown?.status !== "reading") return null;

  return (
    <StartedOn
      // A pane shows one book after the other.
      key={book.id}
      bookId={book.id}
      startedOn={shown.startedOn}
      disabled={isBookHeld}
      room={room}
    />
  );
}

function StartedOn({
  bookId,
  startedOn,
  disabled,
  room,
}: {
  bookId: string;
  startedOn: string | null;
  disabled: boolean;
  room: string;
}) {
  const { t } = useTranslation("reading");
  const format = useFormat();
  const today = useToday();
  const reachable = useServerReachable();
  const colors = useColors();
  const { day, save, saved, problem } = useStartDay(bookId, startedOn);
  const label = !day
    ? t("book.startedUndated")
    : isSameDay(day, today)
      ? t("book.sinceToday")
      : t("book.sinceDay", { date: format.day(day) });
  return (
    <View style={styles.started}>
      <DateChip
        value={day}
        label={label}
        max={today}
        unknown
        disabled={!reachable || disabled}
        save={save}
        colors={roomColors(room)}
      />
      <SavedLine shown={saved} color={white} />
      {problem && (
        <View style={[styles.refusal, { backgroundColor: colors.surface }]}>
          <RefusalText message={problem} />
        </View>
      )}
    </View>
  );
}

const white = lightColors.white;

const styles = StyleSheet.create({
  // The sheet below lies over its lower edge.
  head: {
    alignItems: "center",
    gap: 10,
    paddingHorizontal: pageMargin,
    paddingBottom: 44,
  },
  names: { alignSelf: "stretch", alignItems: "center", gap: 5, marginTop: 4 },
  title: {
    ...titleFont,
    fontSize: 30,
    lineHeight: 33,
    color: white,
    textAlign: "center",
  },
  by: {
    fontSize: 17,
    lineHeight: 22,
    color: "rgba(255, 255, 255, 0.9)",
    textAlign: "center",
  },
  links: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    columnGap: 6,
  },
  small: { fontSize: 15, lineHeight: 20, color: white, textAlign: "center" },
  link: { textDecorationLine: "underline" },
  pills: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 8,
  },
  line: { fontSize: 15, lineHeight: 20, color: white, textAlign: "center" },
  started: { alignItems: "center", gap: 4 },
  refusal: { padding: 8, borderRadius: 10 },
  edge: { alignSelf: "stretch" },
  pressed: { opacity: 0.5 },
});

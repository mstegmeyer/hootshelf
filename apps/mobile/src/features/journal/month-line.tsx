import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import type { Statistics } from "../../data/statistics.ts";
import { useFormat } from "../../format.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { BookCover } from "../books/book-cover.tsx";
import { FormatSymbol } from "../books/format-symbol.tsx";
import { useAnnounce } from "../shell/announce.tsx";
import { CoverLink } from "../shell/cover-link.tsx";
import { TextButton } from "../shell/form-controls.tsx";
import type { FinishedRead } from "./year-shelf.tsx";
import { kindOf, type ReadKind, readsOfMonth } from "./year-shelf-layout.ts";

/** More covers than this are easier to find in the list. */
const coversShown = 12;

/** What stands under the shelf: the year in a sentence, or the chosen month with its books. */
export function MonthLine({
  reads,
  stats,
  month,
  kind,
  hasKinds,
  isHousehold,
  onShowMonth,
  onShowKind,
}: {
  reads: FinishedRead[];
  stats: Statistics;
  month: number | null;
  kind: ReadKind | null;
  /** Whether the buttons above already say how many books there are. */
  hasKinds: boolean;
  isHousehold: boolean;
  onShowMonth: (month: number) => void;
  onShowKind: (kind: ReadKind) => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["journal", "statistics"]);
  const format = useFormat();

  const pages = month === null ? 0 : (stats.pagesPerMonth[month] ?? 0);
  const time = month === null ? 0 : (stats.timePerMonth[month] ?? 0);
  const books = month === null ? [] : readsOfMonth(reads, month);
  const amounts = [
    books.length === 0
      ? t("shelf.nothing")
      : t("books", {
          count: books.length,
          value: format.number(books.length),
        }),
    ...(pages > 0
      ? [
          t("statistics:read.pages", {
            count: pages,
            value: format.number(pages),
          }),
        ]
      : []),
    ...(time > 0 ? [t("shelf.listened", { length: format.length(time) })] : []),
  ];
  const name = month === null ? "" : capitalized(format.month(month, "long"));
  useAnnounce(month !== null && [name, ...amounts].join(", "));

  if (month === null) {
    const { averageRating, notInLibrary } = stats;
    return (
      <View style={styles.line}>
        <Text style={styles.text}>
          {[
            ...(hasKinds ? [] : [t("shelf.books", { count: reads.length })]),
            ...(averageRating !== null
              ? [
                  t("shelf.stars", {
                    count: averageRating,
                    value: format.number(averageRating),
                  }),
                ]
              : []),
            ...(notInLibrary > 0
              ? [t("shelf.outside", { count: notInLibrary })]
              : []),
            t("shelf.tapMonth"),
          ].join(" ")}
        </Text>
        {kind !== null && (
          <View style={styles.list}>
            <TextButton
              label={t("shelf.asList")}
              onPress={() => onShowKind(kind)}
            />
          </View>
        )}
      </View>
    );
  }

  return (
    <View style={[styles.line, styles.month]}>
      <View style={styles.amounts}>
        <Text style={styles.name} accessibilityRole="header">
          {name}
        </Text>
        {amounts.map((amount) => (
          <Text key={amount} style={styles.text}>
            {amount}
          </Text>
        ))}
      </View>
      {books.length > 0 && (
        <View style={styles.covers}>
          {books.slice(0, coversShown).map((read) => (
            <MonthBook
              key={read.readingId}
              read={read}
              faded={kind !== null && kindOf(read) !== kind}
              namesReader={isHousehold}
            />
          ))}
        </View>
      )}
      {/* The covers alone do not tell a household who read them. */}
      {(books.length > coversShown || (isHousehold && books.length > 0)) && (
        <View style={styles.list}>
          <TextButton
            label={t("shelf.asList")}
            onPress={() => onShowMonth(month)}
          />
        </View>
      )}
    </View>
  );
}

/** A month that begins a line, where some languages write it small. */
export const capitalized = (name: string) =>
  name.charAt(0).toLocaleUpperCase() + name.slice(1);

function MonthBook({
  read,
  faded,
  namesReader,
}: {
  read: FinishedRead;
  faded: boolean;
  namesReader: boolean;
}) {
  const styles = useThemed(themedStyles);
  const colors = useColors();
  const { t } = useTranslation(["statistics", "library"]);
  const { book, format, user } = read;
  return (
    <CoverLink
      tab="journal"
      bookId={book.id}
      accessibilityLabel={[
        book.title,
        format && t(`library:format.${format}`),
        namesReader && t("finished.readBy", { name: user.name }),
      ]
        .filter(Boolean)
        .join(", ")}
      hitSlop={4}
      style={faded && styles.faded}
      pressedStyle={styles.pressed}
    >
      {(source) => (
        <>
          {source(
            <BookCover
              id={book.id}
              title={book.title}
              authors={book.authors}
              thumbnailUrl={book.thumbnailUrl}
              size="spine"
              width={44}
            />,
          )}
          {(format === "ebook" || format === "audiobook") && (
            <View style={styles.badge}>
              <FormatSymbol format={format} size={13} color={colors.onInk} />
            </View>
          )}
        </>
      )}
    </CoverLink>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    line: { minHeight: 66 },
    month: {
      flexDirection: "row",
      flexWrap: "wrap",
      columnGap: 14,
      rowGap: 10,
    },
    text: {
      fontSize: 15,
      lineHeight: 22,
      color: colors.inkMuted,
      fontVariant: ["tabular-nums"],
    },
    amounts: { flexGrow: 1, flexShrink: 1, flexBasis: 130 },
    name: {
      fontSize: 17,
      lineHeight: 23,
      fontWeight: "600",
      color: colors.ink,
    },
    covers: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
    list: { width: "100%", alignItems: "flex-start" },
    pressed: { opacity: 0.7 },
    faded: { opacity: 0.25 },
    badge: {
      position: "absolute",
      right: -6,
      bottom: -6,
      width: 26,
      height: 26,
      borderRadius: 13,
      borderWidth: 2,
      borderColor: colors.surface,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.ink,
    },
  }),
);

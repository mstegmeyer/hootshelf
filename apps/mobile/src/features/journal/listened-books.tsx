import { latestListened } from "@hootshelf/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import type { Statistics } from "../../data/statistics.ts";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { BookCover } from "../books/book-cover.tsx";
import { CoverLink } from "../shell/cover-link.tsx";
import { TextButton } from "../shell/form-controls.tsx";
import { JournalSection } from "./journal-section.tsx";

type Listened = Statistics["listened"][number];

const shownAtFirst = 5;

/** The audiobooks of a year with the time listened to each, the latest first. */
export function ListenedBooks({
  listened,
  title,
  year,
  namesListener,
}: {
  listened: Listened[];
  title: string;
  year: number;
  namesListener: boolean;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("journal");
  const [all, setAll] = useState(false);
  if (listened.length === 0) return null;
  const books = latestListened(listened);
  const more = books.length - shownAtFirst;
  return (
    <JournalSection title={title}>
      <View>
        {(all ? books : books.slice(0, shownAtFirst)).map((read, index) => (
          <ListenedRow
            key={read.readingId}
            read={read}
            year={year}
            isFirst={index === 0}
            namesListener={namesListener}
          />
        ))}
        {!all && more > 0 && (
          <View style={styles.more}>
            <TextButton
              label={t("listened.more", { count: more })}
              onPress={() => setAll(true)}
            />
          </View>
        )}
      </View>
    </JournalSection>
  );
}

function ListenedRow({
  read,
  year,
  isFirst,
  namesListener,
}: {
  read: Listened;
  year: number;
  isFirst: boolean;
  namesListener: boolean;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["journal", "books"]);
  const format = useFormat();
  const { book, status, endedOn, user } = read;
  const length = format.length(read.time);

  const howFar = () => {
    if (status === "reading") return t("listened.soFar", { length });
    if (!endedOn) return length;
    const month = endedOn.startsWith(`${year}-`)
      ? format.month(Number(endedOn.slice(5, 7)) - 1, "long")
      : format.monthYear(endedOn);
    return t(
      status === "abandoned" ? "listened.stopped" : "listened.finished",
      {
        length,
        month,
      },
    );
  };
  const lines = [
    ...(book.narrators.length > 0
      ? [`${t("books:page.readBy")} ${format.list(book.narrators)}`]
      : []),
    ...(namesListener ? [user.name] : []),
    howFar(),
  ];

  return (
    <CoverLink
      tab="journal"
      bookId={book.id}
      accessibilityLabel={[book.title, ...lines].join(", ")}
      style={[styles.row, !isFirst && styles.line]}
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
              width={48}
            />,
          )}
          <View style={styles.texts}>
            <Text style={styles.title}>{book.title}</Text>
            {lines.map((line) => (
              <Text key={line} style={styles.text}>
                {line}
              </Text>
            ))}
          </View>
        </>
      )}
    </CoverLink>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
      paddingVertical: 11,
    },
    line: { borderTopWidth: 1, borderTopColor: colors.border },
    pressed: { opacity: 0.7 },
    texts: { flex: 1, gap: 2 },
    title: {
      fontSize: 16,
      lineHeight: 21,
      fontWeight: "600",
      color: colors.ink,
    },
    text: {
      fontSize: 15,
      lineHeight: 20,
      color: colors.inkMuted,
      fontVariant: ["tabular-nums"],
    },
    more: { alignItems: "flex-start" },
  }),
);

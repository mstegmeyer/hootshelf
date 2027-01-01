import { formatPath } from "@hootshelf/core";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import { isDownloaded } from "../../data/downloads.ts";
import { foundParts, type Where } from "../../data/find.ts";
import type { LibraryItem } from "../../data/library.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { BookCover } from "../books/book-cover.tsx";
import { Chevron } from "../shell/chevron.tsx";
import { CoverLink } from "../shell/cover-link.tsx";
import { titleFont } from "../shell/title-font.ts";

/** One of the household's books: what it is, and where. */
export function BookHit({
  item,
  where,
  q = "",
}: {
  item: LibraryItem;
  where: Where;
  /** Marked in the title and the authors. */
  q?: string;
}) {
  const styles = useThemed(hitStyles);
  const place = useWhereText(item, where);
  const authors = item.authors.join(", ");
  return (
    <CoverLink
      tab="find"
      bookId={item.id}
      accessibilityLabel={[item.title, authors, place]
        .filter(Boolean)
        .join(", ")}
      style={styles.row}
      pressedStyle={styles.pressed}
    >
      {(source) => (
        <>
          {source(
            <BookCover
              id={item.id}
              title={item.title}
              authors={item.authors}
              thumbnailUrl={item.thumbnailUrl}
              size="spine"
              width={44}
            />,
          )}
          <View style={styles.text}>
            <Marked style={styles.title} text={item.title} q={q} />
            {authors !== "" && (
              <Marked style={styles.detail} text={authors} q={q} />
            )}
            {place && <Text style={styles.detail}>{place}</Text>}
          </View>
          <Chevron direction="right" />
        </>
      )}
    </CoverLink>
  );
}

export function Marked({
  text,
  q,
  style,
  lines,
}: {
  text: string;
  q: string;
  style: object;
  /** At most so many, the rest cut off. */
  lines?: number;
}) {
  const styles = useThemed(hitStyles);
  return (
    <Text style={style} numberOfLines={lines}>
      {foundParts(text, q).map(
        (part, index): ReactNode =>
          part.found ? (
            // biome-ignore lint/suspicious/noArrayIndexKey: three parts in order
            <Text key={index} style={styles.mark}>
              {part.text}
            </Text>
          ) : (
            part.text
          ),
      )}
    </Text>
  );
}

function useWhereText(item: LibraryItem, where: Where) {
  const { t } = useTranslation(["find", "library", "reading"]);
  const onPhone = useLocalData(
    (db) =>
      where.kind === "file" && item.files.some((f) => isDownloaded(db, f.id)),
  );
  switch (where.kind) {
    case "lent":
      return t("library:shelves.hasIt", { name: where.name });
    case "reading":
      if (where.page === null) return t("where.reading");
      return where.pageCount === null
        ? t("reading:page", { page: where.page })
        : t("reading:pageOf", { page: where.page, total: where.pageCount });
    case "place":
      return formatPath(where.path);
    case "file":
      if (onPhone) return t("where.onPhone");
      return t(item.audiobook ? "where.audiobook" : "where.ebook");
    case "none":
      return null;
  }
}

export const hitStyles = themed((colors) =>
  StyleSheet.create({
    section: { gap: 4 },
    heading: {
      ...titleFont,
      fontSize: 20,
      lineHeight: 26,
      color: colors.ink,
      paddingBottom: 4,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
      minHeight: 64,
      paddingVertical: 8,
    },
    pressed: { opacity: 0.6 },
    text: { flex: 1, gap: 2 },
    title: {
      fontSize: 16,
      lineHeight: 21,
      fontWeight: "600",
      color: colors.ink,
    },
    detail: { fontSize: 14, lineHeight: 19, color: colors.inkMuted },
    mark: { backgroundColor: colors.lentTint, color: colors.ink },
    note: { fontSize: 15, lineHeight: 21, color: colors.inkMuted },
    actions: { alignItems: "flex-start", gap: 8, paddingTop: 8 },
  }),
);

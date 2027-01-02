import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { getBook } from "../../data/library.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import type { BookMatch, Candidate } from "../books/add-book-flow.ts";
import { BookCover } from "../books/book-cover.tsx";

const coverWidth = 120;

/**
 * The household's books that a found one may be, beside the found one as a book
 * of its own. `value` is a book's id, null for "another book", and undefined
 * while nothing is chosen.
 */
export function EditionChoice({
  candidate,
  matches,
  value,
  recordedAt,
  onChoose,
}: {
  candidate: Candidate;
  matches: BookMatch[];
  value: string | null | undefined;
  /** Where a shelf check has a book of these that it misses. */
  recordedAt?: (bookId: string) => string | undefined;
  onChoose: (bookId: string | null) => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("add");
  return (
    <View style={styles.section}>
      <Text style={styles.heading} accessibilityRole="header">
        {t("edition.ask")}
      </Text>
      <View style={styles.editions} accessibilityRole="radiogroup">
        {matches.map(({ book }) => (
          <Mine
            key={book.id}
            book={book}
            recorded={recordedAt?.(book.id)}
            selected={value === book.id}
            onPress={() => onChoose(book.id)}
          />
        ))}
        <Edition
          id={candidate.isbn13 ?? candidate.title}
          title={candidate.title}
          authors={candidate.authors}
          previewUrl={candidate.coverPreviewUrl}
          facts={[candidate.publisher, candidate.publishedYear]}
          pages={candidate.pageCount}
          note={t("edition.other")}
          selected={value === null}
          onPress={() => onChoose(null)}
        />
      </View>
    </View>
  );
}

/** The catalogues' books that a title may mean. */
export function EditionHits({
  candidates,
  onChoose,
}: {
  candidates: Candidate[];
  onChoose: (candidate: Candidate) => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("add");
  return (
    <View style={styles.section}>
      <Text style={styles.heading} accessibilityRole="header">
        {t("edition.ask")}
      </Text>
      <View style={styles.editions}>
        {candidates.map((candidate, index) => (
          <Edition
            // Catalogue results without an ISBN can match in every field.
            // biome-ignore lint/suspicious/noArrayIndexKey: see above
            key={index}
            id={candidate.isbn13 ?? candidate.title}
            title={candidate.title}
            authors={candidate.authors}
            previewUrl={candidate.coverPreviewUrl}
            facts={[candidate.publisher, candidate.publishedYear]}
            pages={candidate.pageCount}
            note={candidate.authors.join(", ")}
            onPress={() => onChoose(candidate)}
          />
        ))}
      </View>
    </View>
  );
}

function Mine({
  book,
  recorded,
  selected,
  onPress,
}: {
  book: BookMatch["book"];
  recorded?: string;
  selected: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation("add");
  const known = useLocalData((db) => getBook(db, book.id));
  return (
    <Edition
      id={book.id}
      title={book.title}
      authors={book.authors}
      thumbnailUrl={book.thumbnailUrl}
      facts={[known?.publishedYear]}
      pages={known?.pageCount}
      note={t("edition.mine")}
      recorded={recorded}
      selected={selected}
      onPress={onPress}
    />
  );
}

function Edition({
  facts,
  pages,
  note,
  recorded,
  selected,
  onPress,
  ...cover
}: {
  id: string;
  title: string;
  authors: string[];
  thumbnailUrl?: string | null;
  previewUrl?: string | null;
  facts: (string | number | null | undefined)[];
  pages: number | null | undefined;
  note: string;
  recorded?: string;
  /** Left out where pressing one goes on at once. */
  selected?: boolean;
  onPress: () => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("add");
  const line = [...facts, pages && t("edition.pages", { count: pages })]
    .filter(Boolean)
    .join(", ");
  return (
    <Pressable
      accessibilityRole={selected === undefined ? "button" : "radio"}
      accessibilityState={{ checked: selected }}
      accessibilityLabel={[...new Set([cover.title, line, note, recorded])]
        .filter(Boolean)
        .join(", ")}
      onPress={onPress}
      style={[styles.edition, selected && styles.selected]}
    >
      <BookCover
        {...cover}
        thumbnailUrl={cover.thumbnailUrl ?? null}
        size="grid"
        width={coverWidth}
      />
      {line !== "" && <Text style={styles.line}>{line}</Text>}
      {note !== "" && <Text style={styles.note}>{note}</Text>}
      {recorded && <Text style={styles.line}>{recorded}</Text>}
    </Pressable>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    section: { gap: 10 },
    heading: {
      fontSize: 16,
      lineHeight: 22,
      fontWeight: "600",
      color: colors.ink,
    },
    editions: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
    edition: {
      width: coverWidth + 12,
      gap: 4,
      padding: 4,
      borderWidth: 2,
      borderRadius: 10,
      borderColor: "transparent",
    },
    selected: { borderColor: colors.accent },
    line: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
    note: { fontSize: 13, lineHeight: 18, color: colors.ink },
  }),
);

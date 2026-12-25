import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { titleFont } from "../shell/title-font.ts";
import type { Candidate } from "./add-book-flow.ts";
import { BookCover } from "./book-cover.tsx";
import type { PickedCover } from "./cover-choice.ts";
import { CoverPencil } from "./cover-pencil.tsx";
import { sourceNames } from "./source-names.ts";

function useSources(candidate: Candidate) {
  const { t } = useTranslation("books");
  const format = useFormat();
  return format.list(sourceNames(t, candidate.sources));
}

export type CardCover = {
  /** The cover chosen instead of the lookup's. */
  picked?: PickedCover;
  /** Given where a cover can be chosen. */
  onChooseCover?: () => void;
};

/**
 * `fileCoverUrl`, the cover inside an uploaded EPUB, wins over the catalogue's,
 * and a chosen one over both.
 */
function Cover({
  candidate,
  fileCoverUrl,
  picked,
  onChooseCover,
}: CardCover & {
  candidate: Candidate;
  fileCoverUrl?: string | null;
}) {
  const preview = !picked
    ? candidate.coverPreviewUrl
    : "file" in picked
      ? picked.file
      : picked.previewUrl;
  const cover = (
    <BookCover
      id={candidate.isbn13 ?? candidate.title}
      title={candidate.title}
      authors={candidate.authors}
      thumbnailUrl={null}
      coverUrl={fileCoverUrl}
      previewUrl={fileCoverUrl && !picked ? null : preview}
      size="small"
      width={56}
    />
  );
  return onChooseCover ? (
    <CoverPencil size="small" onPress={onChooseCover}>
      {cover}
    </CoverPencil>
  ) : (
    cover
  );
}

/** The book a barcode found, as the scan board shows it. */
export function ScannedBook({
  candidate,
  ...cover
}: CardCover & { candidate: Candidate }) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["scan", "books"]);
  const sources = useSources(candidate);
  const facts = [
    candidate.pageCount &&
      t("books:page.pages", { count: candidate.pageCount }),
    t("foundOn", { sources }),
  ].filter(Boolean);

  return (
    <View style={styles.book}>
      <Cover candidate={candidate} {...cover} />
      <View style={styles.text}>
        <Text style={styles.title}>{candidate.title}</Text>
        {candidate.authors.length > 0 && (
          <Text style={styles.authors}>{candidate.authors.join(", ")}</Text>
        )}
        <Text style={styles.facts}>{facts.join(" · ")}</Text>
      </View>
    </View>
  );
}

/** The book a lookup or an e-book file found, as the web's Add dialog shows it. */
export function CandidateCard({
  candidate,
  fileCoverUrl,
  onNotRight,
  ...cover
}: CardCover & {
  candidate: Candidate;
  fileCoverUrl?: string | null;
  onNotRight: () => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("books");
  const format = useFormat();
  const sources = useSources(candidate);
  const facts = [
    candidate.publisher,
    candidate.publishedYear,
    candidate.format && t(`copies.formats.${candidate.format}`),
    candidate.language && format.language(candidate.language),
    candidate.pageCount && t("page.pages", { count: candidate.pageCount }),
  ].filter(Boolean);

  return (
    <View style={[styles.book, styles.card]}>
      <Cover candidate={candidate} fileCoverUrl={fileCoverUrl} {...cover} />
      <View style={styles.text}>
        <Text style={styles.title}>{candidate.title}</Text>
        {candidate.authors.length > 0 && (
          <Text style={styles.authors}>{candidate.authors.join(", ")}</Text>
        )}
        {facts.length > 0 && (
          <Text style={styles.facts}>{facts.join(" · ")}</Text>
        )}
        <Text style={[styles.facts, styles.found]}>
          {t("lookup.foundOn", { sources })}
        </Text>
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={onNotRight}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <Text style={styles.link}>{t("lookup.notRight")}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    book: { flexDirection: "row", gap: 14 },
    card: {
      padding: 16,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      backgroundColor: colors.ground,
    },
    text: { flex: 1, gap: 2 },
    title: {
      ...titleFont,
      fontSize: 18,
      lineHeight: 23,
      color: colors.ink,
    },
    authors: { fontSize: 14, lineHeight: 20, color: colors.ink },
    facts: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
    found: { marginTop: 4 },
    pressed: { opacity: 0.5 },
    link: {
      fontSize: 13,
      lineHeight: 18,
      fontWeight: "600",
      color: colors.accent,
    },
  }),
);

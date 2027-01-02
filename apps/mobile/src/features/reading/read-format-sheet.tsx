import { formatPath, type ReadFormat } from "@hootshelf/core";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { getBook } from "../../data/library.ts";
import { type RefusalCode, setReview } from "../../data/queue.ts";
import { formatsToAsk } from "../../data/read-format.ts";
import { getMyReading } from "../../data/reading.ts";
import { useFormat } from "../../format.ts";
import { localDb } from "../../local-db.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { FormatSymbol } from "../books/format-symbol.tsx";
import { useSession } from "../session/session.ts";
import { useCard } from "../shell/card.ts";
import { SecondaryButton } from "../shell/form-controls.tsx";
import { RefusalText, SheetContent } from "../shell/sheet.tsx";
import { saveChange } from "../sync/save-change.ts";
import { formatQuestionClosed } from "./ask-format.ts";
import { useReadingRefusal } from "./refusal.ts";

/**
 * "How did you read it?" after a book is finished. Closing it in any other way
 * than by an answer leaves the format open.
 */
export function ReadFormatSheet() {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const card = useCard();
  const { bookId, readingId } = useLocalSearchParams<{
    bookId: string;
    readingId: string;
  }>();
  const { t } = useTranslation(["reading", "library", "books"]);
  const format = useFormat();
  const refusalMessage = useReadingRefusal();
  const userId = useSession().user?.id ?? "";
  const book = useLocalData((db) => getBook(db, bookId));
  const borrowedFrom = useLocalData((db) =>
    getMyReading(db, userId, bookId),
  )?.borrowedFrom;
  // Kept, so the rows stay while the sheet closes over the saved answer.
  const [formats] = useState(() => formatsToAsk(localDb, userId, bookId));
  const [refusal, setRefusal] = useState<RefusalCode | null>(null);
  useEffect(() => formatQuestionClosed, []);
  if (!book) return null;

  const details: Record<ReadFormat, () => string> = {
    print: () =>
      [
        ...book.copies.map((copy) =>
          [
            copy.format
              ? t(`books:copies.formats.${copy.format}`)
              : t("books:copies.copy"),
            copy.location && formatPath(copy.location.path),
          ]
            .filter(Boolean)
            .join(", "),
        ),
        borrowedFrom && t("borrowedFrom", { name: borrowedFrom }),
      ]
        .filter(Boolean)
        .join(" · "),
    ebook: () =>
      book.files
        .filter((file) => file.format !== "audio")
        .map((file) => file.format.toUpperCase())
        .join(", "),
    audiobook: () => format.length(book.duration ?? 0),
  };

  const choose = (chosen: ReadFormat) => {
    const refused = saveChange((db, actor) =>
      setReview(db, actor, { bookId, readingId, format: chosen }),
    );
    if (refused) setRefusal(refused);
    else router.back();
  };

  return (
    <SheetContent
      title={t("format.question")}
      footer={
        <>
          <RefusalText message={refusal && refusalMessage(refusal)} />
          <SecondaryButton
            label={t("format.skip")}
            onPress={() => router.back()}
          />
        </>
      }
    >
      <View style={styles.rows}>
        {formats.map((value) => {
          const name = t(`library:format.${value}`);
          const detail = details[value]();
          return (
            <Pressable
              key={value}
              accessibilityRole="button"
              accessibilityLabel={`${name}, ${detail}`}
              onPress={() => choose(value)}
              style={({ pressed }) => [
                styles.row,
                card,
                pressed && styles.pressed,
              ]}
            >
              <FormatSymbol format={value} size={22} color={colors.inkMuted} />
              <View style={styles.text}>
                <Text style={styles.name}>{name}</Text>
                <Text style={styles.detail}>{detail}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </SheetContent>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    rows: { gap: 8 },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minHeight: 56,
      paddingHorizontal: 14,
      paddingVertical: 8,
    },
    pressed: { opacity: 0.5 },
    text: { flex: 1 },
    name: {
      fontSize: 15,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
    },
    detail: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  }),
);

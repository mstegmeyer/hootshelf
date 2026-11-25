import { useMutation } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import { getBook } from "../../data/library.ts";
import { useFormat } from "../../format.ts";
import { colors, fonts } from "../../theme.ts";
import { useLocalData } from "../../use-local-data.ts";
import { PrimaryButton, SecondaryButton } from "../connect/form-controls.tsx";
import { formatPath } from "../locations/path.ts";
import { callServer, useErrorMessage } from "../server/call.ts";
import { RefusalText } from "../shell/sheet.tsx";
import { type AddBookFlow, useBookErrorMessage } from "./add-book-flow.ts";
import { BookCover } from "./book-cover.tsx";
import { type CopyFormat, FormatRow } from "./ownership.tsx";

/** "Already in your library?" and "Same book?", once the server asks. */
export function AddQuestion({
  flow,
  onSkip,
}: {
  flow: AddBookFlow;
  onSkip: () => void;
}) {
  const { t } = useTranslation("books");
  const bookErrorMessage = useBookErrorMessage();
  const { question } = flow;
  if (question?.code === "isbn_taken") {
    return (
      <AlreadyInLibrary
        bookId={question.bookId}
        locationId={flow.ownership.locationId}
        format={flow.ownership.format}
        onAdded={flow.addedCopy}
        onSkip={() => {
          flow.skip();
          onSkip();
        }}
      />
    );
  }
  if (question?.code !== "same_book") return null;
  return (
    <KnownBook bookId={question.bookId} title={t("same.title")}>
      <Text style={styles.text}>{t("same.text")}</Text>
      <RefusalText message={flow.error ? bookErrorMessage(flow.error) : null} />
      <View style={styles.buttons}>
        <PrimaryButton
          label={t("same.attach")}
          busy={flow.isPending}
          onPress={() => flow.answer({ attachTo: question.bookId })}
        />
        <SecondaryButton
          label={t("same.separate")}
          disabled={flow.isPending}
          onPress={() => flow.answer({ keepSeparate: true })}
        />
      </View>
    </KnownBook>
  );
}

/**
 * A book the system already has, with where its copies are, from the phone's
 * copy; the question shows without it until a refresh brings the book.
 */
export function KnownBook({
  bookId,
  title,
  children,
}: {
  bookId: string;
  title?: string;
  children?: ReactNode;
}) {
  const { t } = useTranslation("books");
  const format = useFormat();
  const book = useLocalData((db) => getBook(db, bookId));

  return (
    <View style={styles.known}>
      {title && (
        <Text style={styles.heading} accessibilityRole="header">
          {title}
        </Text>
      )}
      {book && (
        <View style={styles.card}>
          <BookCover
            id={book.id}
            title={book.title}
            authors={book.authors}
            thumbnailUrl={book.thumbnailUrl}
            size="small"
            width={56}
          />
          <View style={styles.cardText}>
            <Text style={styles.title}>{book.title}</Text>
            {book.authors.length > 0 && (
              <Text style={styles.authors}>{book.authors.join(", ")}</Text>
            )}
            {book.copies.length === 0 ? (
              <Text style={styles.copy}>{t("duplicate.noCopies")}</Text>
            ) : (
              <View style={styles.copies}>
                {book.copies.map((copy) => (
                  <Text key={copy.id} style={styles.copy}>
                    {copy.loan
                      ? t("copies.lentTo", {
                          name: copy.loan.contactName,
                          date: format.day(copy.loan.startedOn),
                        })
                      : copy.location
                        ? formatPath(copy.location.path)
                        : t("copies.noLocation")}
                  </Text>
                ))}
              </View>
            )}
          </View>
        </View>
      )}
      {children}
    </View>
  );
}

/** Shown when the ISBN belongs to a book the household already has. */
function AlreadyInLibrary({
  bookId,
  locationId,
  format: initialFormat,
  onAdded,
  onSkip,
}: {
  bookId: string;
  locationId: string | null;
  /** The new copy's format as the lookup found it. */
  format: CopyFormat | null;
  onAdded: (title: string) => void;
  onSkip: () => void;
}) {
  const { t } = useTranslation("books");
  const errorMessage = useErrorMessage();
  const [format, setFormat] = useState(initialFormat);
  const addCopy = useMutation({
    mutationFn: () =>
      callServer((api) =>
        api.books[":id"].copies.$post({
          param: { id: bookId },
          json: { locationId, format },
        }),
      ),
    onSuccess: (updated) => onAdded(updated.title),
  });

  return (
    <KnownBook bookId={bookId} title={t("duplicate.title")}>
      <FormatRow value={format} onChange={setFormat} />
      <RefusalText
        message={addCopy.error ? errorMessage(addCopy.error) : null}
      />
      <View style={styles.buttons}>
        <PrimaryButton
          label={t("duplicate.addCopy")}
          busy={addCopy.isPending}
          onPress={() => addCopy.mutate()}
        />
        <SecondaryButton label={t("duplicate.skip")} onPress={onSkip} />
      </View>
    </KnownBook>
  );
}

const styles = StyleSheet.create({
  known: { gap: 14 },
  heading: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "600",
    color: colors.ink,
  },
  card: {
    flexDirection: "row",
    gap: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.ground,
  },
  cardText: { flex: 1, gap: 2 },
  title: {
    fontFamily: fonts.title,
    fontSize: 18,
    lineHeight: 24,
    color: colors.ink,
  },
  authors: { fontSize: 14, lineHeight: 20, color: colors.ink },
  copies: { marginTop: 4 },
  copy: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  text: { fontSize: 14, lineHeight: 20, color: colors.ink },
  buttons: { gap: 8 },
});

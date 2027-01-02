import { formatPath } from "@hootshelf/core";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { type BookDetail, getBook, listLibrary } from "../../data/library.ts";
import { localDb } from "../../local-db.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { BookCover } from "../books/book-cover.tsx";
import { heldBook } from "../books/removal.ts";
import { NoneBox, Rows } from "../books/section.tsx";
import { useSession } from "../session/session.ts";
import { useCard } from "../shell/card.ts";
import { Field, TextButton } from "../shell/form-controls.tsx";
import { readableColumn } from "../shell/layout.ts";
import { PageScroll } from "../shell/page-scroll.tsx";
import { Toolbar } from "../shell/toolbar";
import { useHeld } from "../sync/held.ts";
import { HouseholdNote } from "./household-note.tsx";

const resultLimit = 8;

/**
 * "Lend a book": finds a book with a copy on the shelf in the phone's copy,
 * then the copy to lend, which opens the lend sheet. As the web's dialog.
 */
export function LendBookSheet() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["loans", "common"]);
  const [chosen, setChosen] = useState<BookDetail>();
  const { contactId } = useLocalSearchParams<{ contactId?: string }>();

  const lend = (bookId: string, copyId: string) =>
    router.replace({
      pathname: "/lend",
      params: { bookId, copyId, contactId },
    });

  const choose = (bookId: string) => {
    const book = getBook(localDb, bookId);
    const onShelf = book?.copies.filter((copy) => !copy.loan) ?? [];
    if (book && onShelf.length === 1 && onShelf[0])
      lend(book.id, onShelf[0].id);
    else if (book) setChosen(book);
  };

  return (
    <>
      <Stack.Screen options={{ title: t("pick.title") }} />
      <Toolbar placement="left">
        <Toolbar.Button onPress={() => router.back()}>
          {t("common:form.cancel")}
        </Toolbar.Button>
      </Toolbar>
      {/* No automaticallyAdjustKeyboardInsets: with the focused first field it scrolls the content under the header as the sheet opens. */}
      <PageScroll
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        {chosen ? (
          <CopyChoice
            book={chosen}
            onChange={() => setChosen(undefined)}
            onChoose={(copyId) => lend(chosen.id, copyId)}
          />
        ) : (
          <BookSearch onChoose={choose} />
        )}
      </PageScroll>
    </>
  );
}

function BookSearch({ onChoose }: { onChoose: (bookId: string) => void }) {
  const styles = useThemed(themedStyles);
  const card = useCard();
  const { t } = useTranslation("loans");
  const userId = useSession().user?.id ?? "";
  const [q, setQ] = useState("");
  const query = q.trim();
  const { has } = useHeld();
  const items = useLocalData((db) =>
    query === ""
      ? []
      : listLibrary(db, userId, {
          q: query,
          availability: "shelf",
          sort: "title",
        }).items,
  )
    .filter(({ id }) => !has(heldBook(id)))
    .slice(0, resultLimit);

  return (
    <View style={styles.search}>
      <Field
        label={t("pick.search")}
        placeholder={t("pick.placeholder")}
        value={q}
        onChangeText={setQ}
        returnKeyType="search"
        autoCapitalize="none"
        autoComplete="off"
        autoCorrect={false}
        autoFocus
      />
      {query !== "" && items.length === 0 && (
        <NoneBox text={t("pick.noMatches")} />
      )}
      {items.length > 0 && (
        <View style={card} accessibilityLabel={t("pick.search")}>
          {items.map((item, index) => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={[item.title, item.authors.join(", ")]
                .filter(Boolean)
                .join(", ")}
              onPress={() => onChoose(item.id)}
              style={({ pressed }) => [
                styles.result,
                index > 0 && styles.line,
                pressed && styles.pressed,
              ]}
            >
              <BookCover
                id={item.id}
                title={item.title}
                authors={item.authors}
                thumbnailUrl={item.thumbnailUrl}
                size="spine"
                width={28}
              />
              <View style={styles.text}>
                <Text style={styles.title} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={styles.authors} numberOfLines={1}>
                  {item.authors.join(", ")}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

/** The copies of the chosen book that are on the shelf, to pick the one to lend. */
function CopyChoice({
  book,
  onChange,
  onChoose,
}: {
  book: BookDetail;
  onChange: () => void;
  onChoose: (copyId: string) => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["loans", "books"]);
  const copies = book.copies.filter((copy) => !copy.loan);

  return (
    <View style={styles.search}>
      <View style={styles.chosen}>
        <Text style={[styles.title, styles.chosenTitle]}>{book.title}</Text>
        <TextButton label={t("pick.change")} onPress={onChange} />
      </View>
      <HouseholdNote bookId={book.id} />
      {copies.length === 0 ? (
        <NoneBox text={t("pick.noCopy")} />
      ) : (
        <>
          <Text style={styles.label}>{t("lend.copy")}</Text>
          <Rows>
            {copies.map((copy, index) => {
              const name = copy.format
                ? t(`books:copies.formats.${copy.format}`)
                : t("books:copies.copy");
              const label = copy.location
                ? `${name} · ${formatPath(copy.location.path)}`
                : name;
              return (
                <Pressable
                  key={copy.id}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  onPress={() => onChoose(copy.id)}
                  style={({ pressed }) => [
                    styles.result,
                    index > 0 && styles.line,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.title}>{label}</Text>
                </Pressable>
              );
            })}
          </Rows>
        </>
      )}
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: { ...readableColumn, padding: 20 },
    search: { gap: 16 },
    result: {
      minHeight: 52,
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingHorizontal: 14,
      paddingVertical: 8,
    },
    line: { borderTopWidth: 1, borderTopColor: colors.border },
    pressed: { opacity: 0.5 },
    text: { flex: 1 },
    title: {
      fontSize: 15,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
    },
    authors: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
    chosen: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    chosenTitle: { flex: 1 },
    label: {
      fontSize: 13,
      lineHeight: 18,
      fontWeight: "600",
      color: colors.ink,
    },
  }),
);

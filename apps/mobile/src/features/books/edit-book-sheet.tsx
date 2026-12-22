import { useMutation } from "@tanstack/react-query";
import { File } from "expo-file-system";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  TextInput,
  type TextInputInstance,
  View,
} from "react-native";
import { type BookDetail, getBook } from "../../data/library.ts";
import { fonts } from "../../theme.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import {
  ApiError,
  callServer,
  errorCode,
  sendFile,
  useErrorMessage,
} from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { openBook } from "../shell/chosen-book.ts";
import { RowButton } from "../shell/form-controls.tsx";
import { readableColumn } from "../shell/layout.ts";
import { useCloseWhileOpen } from "../shell/only-while-open.ts";
import { PlatformSymbol } from "../shell/symbol.tsx";
import { Toolbar } from "../shell/toolbar";
import { refresh, useServerReachable } from "../sync/refresh.ts";
import { useBookErrorMessage } from "./add-book-flow.ts";
import { BookCover } from "./book-cover.tsx";
import { BookFormFields, useBookForm } from "./book-form.tsx";
import { useChooseCover } from "./cover-picker.ts";

/**
 * "Edit details", as the web's edit dialog: the book's details, "Sort as",
 * the cover image and "Load details from the catalogue". `from` is the pathname of the Book page it was
 * opened from.
 */
export function EditBookSheet() {
  const { bookId, from } = useLocalSearchParams<{
    bookId: string;
    from: string;
  }>();
  const book = useLocalData((db) => getBook(db, bookId));
  // The form starts from the book as it was when the sheet opened.
  const [initial] = useState(book);
  if (!initial) return null;
  return <EditBook book={initial} from={from} />;
}

function EditBook({ book, from }: { book: BookDetail; from: string }) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["books", "common"]);
  const bookErrorMessage = useBookErrorMessage();
  const errorMessage = useErrorMessage();
  const reachable = useServerReachable();
  const form = useBookForm({
    title: book.title,
    subtitle: book.subtitle,
    authors: book.authors,
    sortAs: book.sortAs,
    description: book.description,
    pageCount: book.pageCount,
    duration: book.duration,
    publishedYear: book.publishedYear,
    language: book.language,
    genreId: book.genre?.id ?? null,
    isbns: book.isbns,
  });
  const audiobookLength =
    book.files.find((file) => file.format === "audio")?.duration ?? undefined;
  const chooseCover = useChooseCover();
  const [cover, setCover] = useState<string | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const description = useRef<TextInputInstance>(null);
  // iOS keeps only the line with the cursor above the keyboard; the
  // description is several lines tall and the last field, so it is shown
  // whole, with the lines still to be written.
  useEffect(() => {
    const shown = Keyboard.addListener("keyboardDidShow", () => {
      if (TextInput.State.currentlyFocusedInput() === description.current) {
        scroll.current?.scrollToEnd();
      }
    });
    return () => shown.remove();
  }, []);

  const close = useCloseWhileOpen();
  const save = useMutation({
    mutationFn: async () => {
      const values = form.payload();
      const sortAs = form.values.sortAs.trim();
      // Kept as shown, the key would still sort by the old author.
      const staleSortAs =
        values.authors?.[0] !== book.authors[0] && sortAs === book.sortAs;
      await callServer((api) =>
        api.books[":id"].$patch({
          param: { id: book.id },
          json: {
            ...values,
            duration:
              audiobookLength !== undefined ? undefined : values.duration,
            sortAs: staleSortAs ? "" : sortAs,
          },
        }),
      );
      if (cover) {
        await sendFile(
          (api) => api.books[":id"].cover.$url({ param: { id: book.id } }),
          new File(cover),
          "PUT",
        );
      }
      await refresh();
    },
    onSuccess: close,
    // Save is in the navigation bar, away from most fields, so the answer
    // comes as an alert where an inline message could be scrolled away.
    onError: (error) => {
      if (error instanceof ApiError && error.code === "isbn_taken") {
        const otherBookId = String(error.details.bookId);
        Alert.alert(bookErrorMessage(error), undefined, [
          { text: t("add.close"), style: "cancel" },
          {
            text: t("edit.openOther"),
            onPress: () => {
              close();
              openBook(from, otherBookId);
            },
          },
        ]);
      } else {
        Alert.alert(bookErrorMessage(error));
      }
    },
  });

  const reload = useMutation({
    mutationFn: async () => {
      await callServer((api) =>
        api.books[":id"].lookup.$post({ param: { id: book.id } }),
      );
      await refresh();
    },
    onError: (error) => {
      const code = errorCode(error);
      Alert.alert(
        code === "metadata_not_found"
          ? t("update.notFound")
          : code === "metadata_unavailable"
            ? t("lookup.unavailable")
            : errorMessage(error),
      );
    },
  });
  // It replaces what people may have corrected by hand. The sheet closes, as
  // saving the form would bring the old details back; a sheet closed
  // meanwhile must not take the book's page with it, hence the callback here.
  const confirmReload = () =>
    Alert.alert(t("update.title"), t("update.text"), [
      { text: t("common:form.cancel"), style: "cancel" },
      {
        text: t("update.submit"),
        onPress: () =>
          reload.mutate(undefined, { onSuccess: () => router.back() }),
      },
    ]);
  const busy = save.isPending || reload.isPending;
  const reloadDisabled = !reachable || busy;

  return (
    <>
      {/* The form's heading is the title; without one the bar shows the route's name. */}
      <Stack.Screen options={{ title: "" }} />
      <Toolbar placement="left">
        <Toolbar.Button onPress={() => router.back()}>
          {t("common:form.cancel")}
        </Toolbar.Button>
      </Toolbar>
      <Toolbar placement="right">
        <Toolbar.View hidden={!busy}>
          <ActivityIndicator color={colors.inkMuted} />
        </Toolbar.View>
        <Toolbar.Button
          variant="done"
          hidden={busy}
          disabled={!form.complete || !reachable}
          onPress={() => save.mutate()}
        >
          {t("common:form.save")}
        </Toolbar.Button>
      </Toolbar>
      <ScrollView
        ref={scroll}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        <Text style={styles.title} accessibilityRole="header">
          {t("edit.title")}
        </Text>
        {!reachable && <NeedsServerHint />}
        <BookFormFields
          form={form}
          withSortAs
          audiobookLength={audiobookLength}
          descriptionRef={description}
        />
        <View style={styles.cover}>
          <BookCover
            id={book.id}
            title={form.values.title}
            authors={[]}
            thumbnailUrl={book.thumbnailUrl}
            previewUrl={cover}
            size="small"
            width={56}
          />
          <View style={styles.coverText}>
            <Text style={styles.label}>{t("form.cover")}</Text>
            <RowButton
              label={t("form.chooseCover")}
              onPress={async () => {
                const uri = await chooseCover();
                if (uri) setCover(uri);
              }}
            />
          </View>
        </View>
        {/* The catalogues are asked by the saved ISBNs. */}
        {book.isbns.length > 0 && (
          <View style={styles.catalogue}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("update.action")}
              accessibilityHint={t("update.hint")}
              accessibilityState={{ disabled: reloadDisabled }}
              disabled={reloadDisabled}
              onPress={confirmReload}
              style={({ pressed }) => [
                styles.reload,
                (pressed || reloadDisabled) && styles.dimmed,
              ]}
            >
              <PlatformSymbol
                name="arrow.clockwise"
                size={18}
                color={colors.accent}
              />
              <Text style={styles.reloadLabel}>{t("update.action")}</Text>
            </Pressable>
            <Text style={styles.hint}>{t("update.hint")}</Text>
          </View>
        )}
      </ScrollView>
    </>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: { ...readableColumn, padding: 20, paddingBottom: 32, gap: 16 },
    title: {
      fontFamily: fonts.title,
      fontSize: 24,
      lineHeight: 30,
      color: colors.ink,
    },
    cover: { flexDirection: "row", alignItems: "center", gap: 16 },
    coverText: { flex: 1, gap: 8, alignItems: "flex-start" },
    label: {
      fontSize: 13,
      lineHeight: 18,
      fontWeight: "600",
      color: colors.ink,
    },
    catalogue: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
      paddingTop: 8,
    },
    reload: {
      minHeight: 44,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    reloadLabel: {
      flexShrink: 1,
      fontSize: 15,
      fontWeight: "600",
      color: colors.accent,
    },
    dimmed: { opacity: 0.5 },
    hint: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  }),
);

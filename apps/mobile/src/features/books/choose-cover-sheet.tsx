import { useMutation, useQuery } from "@tanstack/react-query";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { getBook } from "../../data/library.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import {
  type Api,
  callServer,
  errorCode,
  useErrorMessage,
} from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { readableColumn, readableWidth } from "../shell/layout.ts";
import { ModalScroll } from "../shell/modal-scroll.tsx";
import { useCloseWhileOpen } from "../shell/only-while-open.ts";
import { usePaneWidth } from "../shell/pane-width.tsx";
import { showSnackbar } from "../shell/snackbar.tsx";
import { Toolbar } from "../shell/toolbar";
import { refresh, useServerReachable, useSyncState } from "../sync/refresh.ts";
import { useBookErrorMessage } from "./add-book-flow.ts";
import { BookCover } from "./book-cover.tsx";
import { coverRequest, sendCover } from "./cover-choice.ts";
import { type CoverOption, coverOptions } from "./cover-options.ts";
import { useCoverSources } from "./cover-picker.ts";
import { sourceNames } from "./source-names.ts";

type Listed = Awaited<
  ReturnType<Awaited<ReturnType<Api["metadata"]["covers"]["$get"]>>["json"]>
>;
type Item = Extract<Listed, { items: unknown }>["items"][number];

// The most the server takes at once.
const maxIsbns = 10;

const padding = 20;
const gap = 10;
// The selection's ring and its distance from the cover.
const ring = 3;
const ringGap = 2;

/**
 * "Choose cover": for the book `bookId`, which is saved at once, or else for
 * the book a lookup found, whose choice is only remembered.
 */
export function ChooseCoverSheet() {
  const { bookId } = useLocalSearchParams<{ bookId?: string }>();
  const book = useLocalData((db) => (bookId ? getBook(db, bookId) : null));
  const [request] = useState(() => (bookId ? undefined : coverRequest()));
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["books", "common"]);
  const errorMessage = useErrorMessage();
  const bookErrorMessage = useBookErrorMessage();
  const reachable = useServerReachable();
  const { coversByTitle } = useSyncState();
  const close = useCloseWhileOpen();
  const sources = useCoverSources();

  const candidate = request?.candidate;
  const picked = request?.picked;
  const isbns = (
    book?.isbns ?? (candidate?.isbn13 ? [candidate.isbn13] : [])
  ).slice(0, maxIsbns);
  const language = book?.language ?? candidate?.language ?? undefined;
  const title = book?.title ?? candidate?.title ?? "";
  const authors = book?.authors ?? candidate?.authors ?? [];
  const [author] = authors;
  const hasCurrent = Boolean(book?.coverUrl ?? request?.suggested.previewUrl);

  const [initial] = useState(() => {
    if (picked) return "file" in picked ? picked.file : picked.url;
    return hasCurrent ? "current" : null;
  });
  const [selected, setSelected] = useState(initial);
  const [own, setOwn] = useState(
    picked && "file" in picked ? picked.file : null,
  );
  const [failed, setFailed] = useState<string[]>([]);

  const covers = useQuery({
    queryKey: ["covers", isbns, language, title, author],
    queryFn: () =>
      callServer((api) =>
        api.metadata.covers.$get({
          query: {
            isbns: isbns.join(",") || undefined,
            language,
            title,
            author,
          },
        }),
      ),
    enabled: isbns.length > 0 || coversByTitle,
    retry: false,
  });

  const { yours, others } = coverOptions({
    items: covers.data?.items ?? [],
    hasCurrent,
    currentUrl: request?.suggested.url ?? null,
    own,
    failed,
  });
  const chosen = [...yours, ...others].find(({ key }) => key === selected);
  const noneFound =
    covers.data && ![...yours, ...others].some(({ kind }) => kind === "found");

  const save = useMutation({
    mutationFn: async (option: CoverOption<Item>) => {
      if (!bookId) return;
      if (option.kind === "found") {
        await callServer((api) =>
          api.books[":id"].cover.choose.$post({
            param: { id: bookId },
            json: { url: option.item.url },
          }),
        );
      } else if (option.kind === "own") {
        await sendCover(bookId, option.key);
      }
      await refresh();
    },
    onSuccess: close,
    // Scrolled away, an inline message would go unseen: Use is in the
    // navigation bar.
    onError: (error) => {
      const code = errorCode(error);
      showSnackbar({
        message:
          code === "metadata_unavailable" || code === "validation_failed"
            ? t("covers.failed")
            : bookErrorMessage(error),
        tone: "error",
      });
    },
  });

  const use = () => {
    if (!chosen) return;
    if (!request) return save.mutate(chosen);
    request.onPick(
      chosen.kind === "found"
        ? { url: chosen.item.url, previewUrl: chosen.item.previewUrl }
        : chosen.kind === "own"
          ? { file: chosen.key }
          : undefined,
    );
    router.back();
  };

  const add = (choose: () => Promise<string | null>) => async () => {
    const uri = await choose();
    if (!uri) return;
    setOwn(uri);
    setSelected(uri);
  };

  const [width, setWidth] = useState(Math.min(usePaneWidth(), readableWidth));
  const column = Math.floor((width - 2 * padding - 2 * gap) / 3);
  const coverWidth = column - 2 * (ring + ringGap);

  const captions = (option: CoverOption<Item>): string[] => {
    if (option.kind === "own") return [t("covers.ownImage")];
    if (option.kind === "current") {
      return book
        ? [t("covers.current"), t("covers.inLibrary")]
        : [t("covers.suggested"), t("covers.fromLookup")];
    }
    const { source, sameEdition, publishedYear } = option.item;
    const [name = ""] = sourceNames(t, [source]);
    if (sameEdition) return [name, t("covers.yourIsbn")];
    return publishedYear ? [String(publishedYear), name] : [name];
  };
  const label = (option: CoverOption<Item>) => {
    if (option.kind !== "found") return captions(option).join(", ");
    const [source = ""] = sourceNames(t, [option.item.source]);
    const year = option.item.publishedYear;
    return year
      ? t("covers.optionYear", { source, year })
      : t("covers.option", { source });
  };

  const cell = (option: CoverOption<Item>) => (
    <Pressable
      key={option.key}
      accessibilityRole="button"
      accessibilityLabel={label(option)}
      accessibilityState={{ selected: option.key === selected }}
      onPress={() => setSelected(option.key)}
      style={[styles.cell, { width: column }]}
    >
      <View style={[styles.ring, option.key === selected && styles.selected]}>
        <BookCover
          id={bookId ?? candidate?.isbn13 ?? title}
          title={title}
          authors={authors}
          thumbnailUrl={
            option.kind === "current" ? (book?.thumbnailUrl ?? null) : null
          }
          coverUrl={option.kind === "current" ? book?.coverUrl : null}
          previewUrl={
            option.kind === "found"
              ? option.item.previewUrl
              : option.kind === "own"
                ? option.key
                : request?.suggested.previewUrl
          }
          size="small"
          width={coverWidth}
          backgroundColor={option.kind === "found" ? colors.sidebar : undefined}
          onError={
            option.kind === "found"
              ? () => setFailed((urls) => [...urls, option.key])
              : undefined
          }
        />
      </View>
      {captions(option).map((line, index) => (
        <Text
          // Two fixed lines, which may read the same.
          // biome-ignore lint/suspicious/noArrayIndexKey: see above
          key={index}
          style={index === 0 ? styles.caption : styles.detail}
        >
          {line}
        </Text>
      ))}
    </Pressable>
  );

  if (!book && !request) return null;

  return (
    <>
      <Stack.Screen options={{ title: t("covers.title") }} />
      <Toolbar placement="left">
        <Toolbar.Button onPress={() => router.back()}>
          {t("common:form.cancel")}
        </Toolbar.Button>
      </Toolbar>
      <Toolbar placement="right">
        <Toolbar.View hidden={!save.isPending}>
          <ActivityIndicator color={colors.inkMuted} />
        </Toolbar.View>
        <Toolbar.Button
          variant="done"
          hidden={save.isPending}
          disabled={!chosen || selected === initial || (!request && !reachable)}
          onPress={use}
        >
          {t("covers.useShort")}
        </Toolbar.Button>
      </Toolbar>
      <ModalScroll contentContainerStyle={styles.content}>
        <View
          style={styles.groups}
          onLayout={(event) =>
            setWidth(event.nativeEvent.layout.width + 2 * padding)
          }
        >
          {!request && !reachable && <NeedsServerHint />}
          {(yours.length > 0 || covers.isLoading) && (
            <View style={styles.group}>
              <Text style={styles.heading} accessibilityRole="header">
                {t("covers.yourEdition")}
              </Text>
              <View style={styles.grid}>
                {yours.map(cell)}
                {covers.isLoading && (
                  <View
                    accessible
                    accessibilityLabel={t("covers.searching")}
                    style={[styles.cell, { width: column }]}
                  >
                    <View style={styles.ring}>
                      <View
                        style={[
                          styles.placeholder,
                          { width: coverWidth, height: coverWidth * 1.5 },
                        ]}
                      />
                    </View>
                  </View>
                )}
              </View>
            </View>
          )}
          {noneFound && (
            <Text style={styles.message}>
              {covers.data?.incomplete
                ? t("lookup.unavailable")
                : t("covers.noneFound")}
            </Text>
          )}
          {covers.error && (
            <Text style={styles.message}>{errorMessage(covers.error)}</Text>
          )}
          <View style={styles.card}>
            <Pressable
              accessibilityRole="button"
              onPress={add(sources.fromCamera)}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            >
              <Text style={styles.rowLabel}>{t("form.coverFromCamera")}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={add(sources.fromPhotos)}
              style={({ pressed }) => [
                styles.row,
                styles.separated,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.rowLabel}>{t("form.coverFromPhotos")}</Text>
            </Pressable>
          </View>
          {others.length > 0 && (
            <View style={styles.group}>
              <Text style={styles.heading} accessibilityRole="header">
                {covers.data?.byTitle
                  ? t("covers.possiblyOtherEdition")
                  : t("covers.otherEditions")}
              </Text>
              <View style={styles.grid}>{others.map(cell)}</View>
            </View>
          )}
        </View>
      </ModalScroll>
    </>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: { ...readableColumn, padding },
    groups: { gap: 20 },
    group: { gap: 10 },
    heading: {
      fontSize: 13,
      lineHeight: 18,
      fontWeight: "600",
      color: colors.ink,
    },
    grid: {
      flexDirection: "row",
      flexWrap: "wrap",
      columnGap: gap,
      rowGap: 14,
    },
    cell: { alignItems: "center" },
    ring: {
      padding: ringGap,
      borderWidth: ring,
      borderColor: "transparent",
      borderRadius: 8,
      marginBottom: 4,
    },
    selected: { borderColor: colors.accent },
    placeholder: { borderRadius: 4, backgroundColor: colors.sidebar },
    caption: {
      fontSize: 13,
      lineHeight: 18,
      textAlign: "center",
      color: colors.ink,
    },
    detail: {
      fontSize: 12,
      lineHeight: 16,
      textAlign: "center",
      color: colors.inkMuted,
    },
    message: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    card: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      backgroundColor: colors.ground,
    },
    row: { minHeight: 48, justifyContent: "center", paddingHorizontal: 14 },
    separated: { borderTopWidth: 1, borderTopColor: colors.border },
    pressed: { opacity: 0.5 },
    rowLabel: { fontSize: 15, fontWeight: "600", color: colors.accent },
  }),
);

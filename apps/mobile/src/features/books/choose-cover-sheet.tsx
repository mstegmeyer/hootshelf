import { useQuery } from "@tanstack/react-query";
import { File, Paths } from "expo-file-system";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { getBook } from "../../data/library.ts";
import { thumbnailName, withoutTone } from "../../data/thumbnail-name.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import {
  type Api,
  callServer,
  errorCode,
  useErrorMessage,
} from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { getSession } from "../session/session.ts";
import {
  readableColumn,
  readableWidth,
  sheetMargin,
  twoPaneMinWidth,
} from "../shell/layout.ts";
import { usePaneWidth } from "../shell/pane-width.tsx";
import { Ring } from "../shell/ring.tsx";
import { RefusalText, useSheetBottom } from "../shell/sheet.tsx";
import { useSheetSides } from "../shell/side-space.tsx";
import { showSnackbar } from "../shell/snackbar.tsx";
import { titleFont } from "../shell/title-font.ts";
import { refresh, useServerReachable, useSyncState } from "../sync/refresh.ts";
import { useBookErrorMessage } from "./add-book-flow.ts";
import { BookCover } from "./book-cover.tsx";
import {
  type CoveredBook,
  coverRequest,
  createCoverTrial,
  restoreCover,
  sendCover,
} from "./cover-choice.ts";
import { type CoverOption, coverOptions } from "./cover-options.ts";
import { useCoverSources } from "./cover-picker.ts";
import { Rows } from "./section.tsx";
import { sourceNames } from "./source-names.ts";
import { keepThumbnail } from "./thumbnails.ts";

type Listed = Awaited<
  ReturnType<Awaited<ReturnType<Api["metadata"]["covers"]["$get"]>>["json"]>
>;
type Item = Extract<Listed, { items: unknown }>["items"][number];

// The most the server takes at once.
const maxIsbns = 10;

const gap = 10;
// The selection's ring and its distance from the cover.
const ring = 3;
const ringGap = 2;
// The cover on top of the sheet, where the sheet hides the book's.
const topWidth = 110;

type Option = CoverOption<Item>;

const address = (coverUrl: string | null) => coverUrl && withoutTone(coverUrl);

/** Puts one of the listed covers on the book and tells every list. */
async function putOnBook(bookId: string, option: Option): Promise<CoveredBook> {
  if (option.kind === "own") return sendCover(bookId, option.key);
  return callServer((api) =>
    api.books[":id"].cover.choose.$post({
      param: { id: bookId },
      json: { url: option.key },
    }),
  );
}

/**
 * The cover the book had when the sheet opened, as a file in the cache folder,
 * from where it can be put back. Fetched once, and again after a failure.
 */
function keeper(coverUrl: string | null) {
  let kept: Promise<string | null> | undefined;
  const fetch = async () => {
    const { server, token } = getSession();
    if (!coverUrl) return null;
    const file = new File(Paths.cache, `cover-${thumbnailName(coverUrl)}.jpg`);
    await File.downloadFileAsync(`${server}${withoutTone(coverUrl)}`, file, {
      headers: { Authorization: `Bearer ${token}` },
      idempotent: true,
    });
    return file.uri;
  };
  return () => {
    kept ??= fetch().catch((error: unknown) => {
      kept = undefined;
      throw error;
    });
    return kept;
  };
}

/**
 * "Choose cover": a cover pressed is on the book `bookId` at once, and the
 * first one puts back what was there. Without a book, the choice is only
 * remembered for the one a lookup found.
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
  const sources = useCoverSources();
  const paneWidth = usePaneWidth();
  const bottom = useSheetBottom();
  const sides = useSheetSides(sheetMargin);

  const candidate = request?.candidate;
  const picked = request?.picked;
  const isbns = (
    book?.isbns ?? (candidate?.isbn13 ? [candidate.isbn13] : [])
  ).slice(0, maxIsbns);
  const language = book?.language ?? candidate?.language ?? undefined;
  const title = book?.title ?? candidate?.title ?? "";
  const authors = book?.authors ?? candidate?.authors ?? [];
  const [author] = authors;

  const [opened] = useState(() => ({
    coverUrl: book?.coverUrl ?? null,
    thumbnailUrl: book?.thumbnailUrl ?? null,
  }));
  const [keep] = useState(() => keeper(opened.coverUrl));
  const [keptUri, setKeptUri] = useState<string | null>(null);
  const [own, setOwn] = useState(
    picked && "file" in picked ? picked.file : null,
  );
  const [failed, setFailed] = useState<string[]>([]);
  const [selected, setSelected] = useState(() => {
    if (picked) return "file" in picked ? picked.file : picked.url;
    return "current";
  });
  const [tried, setTried] = useState<{ pressed?: string; current?: string }>();
  const [refused, setRefused] = useState<{ key: string; message: string }>();
  const isOpen = useRef(true);
  // The addresses this sheet knows the book's cover by.
  const [known] = useState(() => new Set([address(opened.coverUrl)]));

  const [trial] = useState(() => {
    if (!bookId) return undefined;
    const settle = async (change: Promise<CoveredBook>) => {
      const answer = await change;
      known.add(address(answer.coverUrl));
      const { server, token } = getSession();
      // With its thumbnail on the phone, the cover and its colour change
      // together.
      if (answer.thumbnailUrl && server && token) {
        await keepThumbnail(server, token, answer.thumbnailUrl);
      }
      await refresh();
    };
    const oldCover = async () => {
      const uri = await keep();
      setKeptUri(uri);
      return uri;
    };
    const created = createCoverTrial<Option>({
      // Nothing is tried before the old cover is safe.
      put: async (option) => {
        await oldCover();
        await settle(putOnBook(bookId, option));
      },
      restore: async () => settle(restoreCover(bookId, await oldCover())),
      onChange: () =>
        setTried({ pressed: created.pressed, current: created.current }),
      onError: (error, option) => {
        const code = errorCode(error);
        const message =
          code === "metadata_unavailable" || code === "validation_failed"
            ? t("covers.failed")
            : bookErrorMessage(error);
        // The message at the bottom lies behind the sheet.
        if (isOpen.current) setRefused({ key: option.key, message });
        else showSnackbar({ message, tone: "error" });
      },
    });
    return created;
  });

  useEffect(() => {
    isOpen.current = true;
    if (bookId) {
      keep().then(setKeptUri, () => {});
    }
    return () => {
      isOpen.current = false;
    };
  }, [bookId, keep]);

  // A cover that another device gave the book: what is pressed next is sent.
  const shownAddress = address(book?.coverUrl ?? null);
  useEffect(() => {
    if (trial && !trial.isSending && !known.has(shownAddress)) trial.forget();
  }, [trial, known, shownAddress]);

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

  const {
    yours,
    others,
    own: ownOption,
  } = coverOptions({
    items: covers.data?.items ?? [],
    hasCurrent: Boolean(book) || Boolean(request?.suggested.previewUrl),
    currentUrl: request?.suggested.url ?? null,
    own,
    failed,
  });
  const noneFound =
    covers.data && ![...yours, ...others].some(({ kind }) => kind === "found");
  const pressed = trial ? (tried ? tried.pressed : "current") : selected;
  const onServer = tried?.current;
  const isOffline = Boolean(trial) && !reachable;

  const press = (option: Option) => {
    setRefused(undefined);
    if (trial) return trial.press(option);
    setSelected(option.key);
    request?.onPick(
      option.kind === "found"
        ? { url: option.item.url, previewUrl: option.item.previewUrl }
        : option.kind === "own"
          ? { file: option.key }
          : undefined,
    );
  };

  const add = (choose: () => Promise<string | null>) => async () => {
    const uri = await choose();
    if (!uri) return;
    setOwn(uri);
    press({ key: uri, kind: "own" });
  };

  const [width, setWidth] = useState(
    Math.min(paneWidth, readableWidth) - 2 * sheetMargin,
  );
  const column = Math.floor((width - 2 * gap) / 3);
  const coverWidth = column - 2 * (ring + ringGap);

  // Only a phone's sheet of half the height leaves the book's cover in sight.
  const hidesBook =
    !book ||
    process.env.EXPO_OS !== "ios" ||
    (Platform.OS === "ios" && Platform.isPad) ||
    paneWidth >= twoPaneMinWidth;

  const picture = (option: Option, shownWidth: number) => {
    const isKept = option.kind === "current" && keptUri !== null;
    return (
      <BookCover
        id={bookId ?? candidate?.isbn13 ?? title}
        title={title}
        authors={authors}
        thumbnailUrl={
          option.kind === "current" && !isKept ? opened.thumbnailUrl : null
        }
        coverUrl={option.kind === "current" && !isKept ? opened.coverUrl : null}
        previewUrl={
          option.kind === "found"
            ? option.item.previewUrl
            : option.kind === "own"
              ? option.key
              : isKept
                ? keptUri
                : request?.suggested.previewUrl
        }
        size="small"
        width={shownWidth}
        backgroundColor={option.kind === "found" ? colors.raised : undefined}
        onError={
          option.kind === "found"
            ? () => setFailed((urls) => [...urls, option.key])
            : undefined
        }
      />
    );
  };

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

  const cell = (option: Option) => {
    const isPressed = option.key === pressed;
    const isSent = isPressed && onServer === option.key;
    return (
      <Pressable
        key={option.key}
        accessibilityRole="button"
        accessibilityLabel={label(option)}
        accessibilityState={{
          selected: isPressed,
          busy: Boolean(trial && tried && isPressed && !isSent),
        }}
        onPress={() => {
          if (!isOffline) press(option);
        }}
        style={[styles.cell, { width: column }, isOffline && styles.dimmed]}
      >
        <View style={[styles.ring, isPressed && styles.selected]}>
          {picture(option, coverWidth)}
          {trial && tried && isPressed && (
            <View style={styles.badge}>
              <Ring
                phase={isSent ? "done" : "working"}
                color={colors.onAccent}
              />
            </View>
          )}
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
        {refused?.key === option.key && (
          <RefusalText message={refused.message} />
        )}
      </Pressable>
    );
  };

  if (!book && !request) return null;

  const onTop = [...yours, ...others, ...(ownOption ? [ownOption] : [])].find(
    ({ key }) => key === pressed,
  );

  return (
    <ScrollView
      nestedScrollEnabled
      contentContainerStyle={[
        styles.content,
        sides,
        { paddingBottom: bottom + 32 },
      ]}
    >
      <View
        style={styles.groups}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      >
        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header">
            {t("covers.title")}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.back()}
            style={({ pressed }) => [styles.close, pressed && styles.pressed]}
          >
            <Text style={styles.rowLabel}>{t("common:form.done")}</Text>
          </Pressable>
        </View>
        {hidesBook && onTop && (
          <View style={styles.onTop}>{picture(onTop, topWidth)}</View>
        )}
        {isOffline && <NeedsServerHint />}
        {(yours.length > 0 || covers.isLoading) && (
          <View style={styles.group}>
            <Text style={styles.heading} accessibilityRole="header">
              {t("covers.yourEdition")}
            </Text>
            <View style={styles.grid}>
              {yours.map(cell)}
              {covers.isLoading &&
                [0, 1, 2].map((place) => (
                  <View
                    key={place}
                    accessible={place === 0}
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
                ))}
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
        <View style={styles.group}>
          <Text style={styles.heading} accessibilityRole="header">
            {t("covers.ownImage")}
          </Text>
          {ownOption && <View style={styles.grid}>{cell(ownOption)}</View>}
          <Rows>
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
          </Rows>
        </View>
      </View>
    </ScrollView>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: { ...readableColumn, paddingTop: 20 },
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
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    title: {
      ...titleFont,
      flex: 1,
      fontSize: 20,
      lineHeight: 26,
      color: colors.ink,
    },
    close: { minHeight: 44, minWidth: 44, justifyContent: "center" },
    onTop: { alignItems: "center" },
    badge: {
      position: "absolute",
      right: 0,
      bottom: 0,
      padding: 4,
      borderRadius: 999,
      backgroundColor: colors.accent,
    },
    dimmed: { opacity: 0.5 },
    ring: {
      padding: ringGap,
      borderWidth: ring,
      borderColor: "transparent",
      borderRadius: 8,
      marginBottom: 4,
    },
    selected: { borderColor: colors.accent },
    placeholder: { borderRadius: 4, backgroundColor: colors.raised },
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
    row: { minHeight: 48, justifyContent: "center", paddingHorizontal: 14 },
    separated: { borderTopWidth: 1, borderTopColor: colors.border },
    pressed: { opacity: 0.5 },
    rowLabel: { fontSize: 15, fontWeight: "600", color: colors.accent },
  }),
);

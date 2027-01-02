import { Stack } from "expo-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { moveWanted } from "../../data/queue.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { BookCover } from "../books/book-cover.tsx";
import { openFind } from "../find/open-find.ts";
import { usePageEnd } from "../player/mini-player.tsx";
import { useStartReadThrough } from "../reading/start-bar.tsx";
import { showActionMenu } from "../shell/action-menu";
import { CoverLink } from "../shell/cover-link.tsx";
import { TextButton } from "../shell/form-controls.tsx";
import { pageMargin, readableColumn } from "../shell/layout.ts";
import { MoreButton } from "../shell/more-button.tsx";
import { ReorderList, type RowMoves } from "../shell/reorder-list.tsx";
import { ReorderScroll } from "../shell/reorder-scroll.tsx";
import { showSnackbar } from "../shell/snackbar.tsx";
import { usePullToRefresh, useSyncState } from "../sync/refresh.ts";
import { saveChange } from "../sync/save-change.ts";
import { WaitingMark } from "../sync/waiting-mark.tsx";
import { wantedRow } from "./lists-layout.ts";
import { useWantedBooks, type WantedBook } from "./want-shelf.tsx";

const keyOf = ({ book }: WantedBook) => book.id;

/** Every book one wants to read, to be put into one's own order. */
export function WantScreen() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["journal", "reading", "common"]);
  const { height, placeBelow } = wantedRow(useWindowDimensions().fontScale);
  const { inset, scroll, covered } = usePageEnd();
  const { refreshing, onRefresh } = usePullToRefresh();
  const { wantOrder } = useSyncState();
  const wanted = useWantedBooks();
  return (
    <>
      <Stack.Screen options={{ title: t("reading:want.title") }} />
      <ReorderScroll
        {...scroll}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[styles.content, { paddingBottom: 32 + inset }]}
        refreshing={refreshing}
        onRefresh={onRefresh}
        coveredBelow={covered}
      >
        {wanted.length === 0 ? (
          <View style={styles.none}>
            <Text style={styles.empty}>{t("want.empty")}</Text>
            <TextButton
              label={t("common:nav.addBook")}
              onPress={() => openFind()}
            />
          </View>
        ) : (
          <ReorderList
            items={wanted}
            keyOf={keyOf}
            rowHeight={height}
            movable={wantOrder}
            onMoved={({ book }, beside) =>
              saveChange((db, actor) =>
                moveWanted(db, actor, { bookId: book.id, beside }),
              )
            }
            renderRow={(item, handle, moves) => (
              <WantedRow
                item={item}
                placeBelow={placeBelow}
                handle={handle}
                moves={moves}
              />
            )}
          />
        )}
      </ReorderScroll>
    </>
  );
}

function WantedRow({
  item,
  placeBelow,
  handle,
  moves,
}: {
  item: WantedBook;
  /** Whether the place has lines of its own instead of the authors' rest. */
  placeBelow: boolean;
  handle: ReactNode;
  moves: RowMoves;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation([
    "journal",
    "reading",
    "reader",
    "sync",
    "common",
  ]);
  const start = useStartReadThrough();
  const { book, place, waiting } = item;
  const authors = book.authors.join(", ");
  const startReading = {
    label: t("reader:startReading"),
    onPress: () => {
      if (!start(book.id)) return;
      // The book leaves the list, which nothing else on this page explains.
      showSnackbar({ message: t("want.started", { title: book.title }) });
    },
  };
  return (
    <View style={styles.row}>
      <CoverLink
        tab="journal"
        bookId={book.id}
        fromPage
        accessibilityLabel={[
          book.title,
          authors,
          place,
          waiting && t("sync:waitingMark"),
        ]
          .filter(Boolean)
          .join(", ")}
        {...moves.accessibility}
        style={styles.book}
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
                size="small"
                width={40}
              >
                {waiting && <WaitingMark iconOnly />}
              </BookCover>,
            )}
            <View style={styles.texts}>
              <Text style={styles.title} numberOfLines={2}>
                {book.title}
              </Text>
              <View style={!placeBelow && styles.about}>
                {authors !== "" && (
                  <Text style={[styles.text, styles.authors]} numberOfLines={1}>
                    {authors}
                  </Text>
                )}
                <Text
                  style={[
                    styles.text,
                    styles.place,
                    !placeBelow && styles.beside,
                  ]}
                  numberOfLines={placeBelow ? 2 : 1}
                >
                  {place}
                </Text>
              </View>
            </View>
          </>
        )}
      </CoverLink>
      <MoreButton
        label={t("reading:want.menu", { title: book.title })}
        onPress={() =>
          showActionMenu({
            title: book.title,
            actions: [startReading, ...moves.menu],
            cancel: t("common:form.cancel"),
          })
        }
      />
      {handle}
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: { ...readableColumn, padding: pageMargin },
    none: { alignItems: "flex-start", gap: 8 },
    empty: { fontSize: 15, lineHeight: 22, color: colors.inkMuted },
    row: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    book: {
      flex: 1,
      alignSelf: "stretch",
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
    },
    pressed: { opacity: 0.7 },
    texts: { flex: 1 },
    title: {
      fontSize: 15,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
    },
    about: { flexDirection: "row", columnGap: 10 },
    text: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
    // The place is what the list is read for, so the authors give way.
    authors: { flexShrink: 1 },
    place: { fontWeight: "600" },
    beside: { flexShrink: 0, maxWidth: "80%" },
  }),
);

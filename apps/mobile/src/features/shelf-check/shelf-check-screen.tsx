import {
  router,
  Stack,
  useFocusEffect,
  useLocalSearchParams,
} from "expo-router";
import { type RefObject, useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, FlatList, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  type CheckRow,
  finishCheck,
  getCheck,
  moveFromCheck,
  type OpenCheck,
  toggleRow,
  undoMoves,
} from "../../data/shelf-check.ts";
import { type ShelfLine, shelfLines } from "../../data/shelf-check-list.ts";
import { isOpen } from "../../data/shelf-check-rules.ts";
import { keepToAdd } from "../../data/to-add.ts";
import { localDb } from "../../local-db.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { besideMargin, pageMargin, readableColumn } from "../shell/layout.ts";
import { useMessageRoom } from "../shell/message-room.ts";
import { PlatformSymbol } from "../shell/symbol.tsx";
import { titleFont } from "../shell/title-font.ts";
import { Toolbar } from "../shell/toolbar";
import { usePickSheet } from "../shell/use-pick-sheet.ts";
import { useServerReachable } from "../sync/refresh.ts";
import { queueChange, saveChange } from "../sync/save-change.ts";
import { useWaitingIds } from "../sync/waiting-mark.tsx";
import { BarButton } from "./bar-button.tsx";
import { CheckedBookRow } from "./checked-book-row.tsx";
import { GroupHeading, PlaceHeading } from "./headings.tsx";
import { usePlaceName } from "./row-place.tsx";

/**
 * A check's list and result in one: what is not as recorded comes first, each
 * with what puts it right.
 */
export function ShelfCheckScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const check = useLocalData((db) => getCheck(db, id));
  // Still drawn while the screen closes after "Finish" deleted the check.
  const [finished, setFinished] = useState<OpenCheck>();
  const [opened, setOpened] = useState<CheckRow[]>(() => check?.rows ?? []);
  const [movedTogether, setMovedTogether] = useState<string[]>([]);
  const coveredBySheet = useRef(false);
  const list = useRef<FlatList<ShelfLine>>(null);

  useFocusEffect(
    useCallback(() => {
      // Back from the question where a book stands or from adding one, which
      // is no new opening: the rows stay where they are, and "Undo all" stays
      // on offer.
      if (coveredBySheet.current) {
        coveredBySheet.current = false;
        return;
      }
      setOpened(getCheck(localDb, id)?.rows ?? []);
      setMovedTogether([]);
      // Android keeps the old offset even past the end of a shorter list.
      list.current?.scrollToOffset({ offset: 0, animated: false });
    }, [id]),
  );
  // The place was deleted meanwhile.
  const gone = !check && !finished;
  useFocusEffect(
    useCallback(() => {
      if (gone) router.back();
    }, [gone]),
  );

  const shown = check ?? finished;
  if (!shown) return null;
  return (
    <CheckList
      id={id}
      list={list}
      check={shown}
      opened={opened}
      movedTogether={movedTogether}
      onMovedTogether={setMovedTogether}
      onSheet={() => {
        coveredBySheet.current = true;
      }}
      onFinish={() => {
        setFinished(shown);
        finishCheck(localDb, id);
        router.back();
      }}
    />
  );
}

function CheckList({
  id,
  list,
  check,
  opened,
  movedTogether,
  onMovedTogether,
  onSheet,
  onFinish,
}: {
  id: string;
  list: RefObject<FlatList<ShelfLine> | null>;
  check: OpenCheck;
  /** The rows as they were when the list was opened. */
  opened: CheckRow[];
  /** The copies "Move all here" moved, taken back together too. */
  movedTogether: string[];
  onMovedTogether: (copyIds: string[]) => void;
  /** Called before a sheet that asks about a book covers the list. */
  onSheet: () => void;
  onFinish: () => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["shelf-check", "common"]);
  const pick = usePickSheet();
  const insets = useSafeAreaInsets();
  const reachable = useServerReachable();
  const waiting = useWaitingIds().copies;
  const placeName = usePlaceName(check);
  const [hereUnfolded, setHereUnfolded] = useState(false);
  const [barHeight, setBarHeight] = useState(0);
  const { room, scroll } = useMessageRoom(barHeight);

  const { rows, scope } = check;
  const lines = shelfLines(check, opened, hereUnfolded);
  const open = rows.filter(isOpen).length;
  const done = open === 0 && rows.length > 0;
  const hasDifferences = lines.some(
    (line) =>
      line.type === "group" &&
      ["missing", "elsewhere", "unknown"].includes(line.group),
  );
  const elsewhere = rows.flatMap((row) =>
    row.group === "elsewhere" && isOpen(row) && row.copy ? [row.copy.id] : [],
  );

  const askWhere = (
    title: string,
    subtitle: string,
    onPlace: (locationId: string) => void,
  ) => {
    if (scope.length === 1) {
      onPlace(id);
      return;
    }
    onSheet();
    pick({
      kind: "place",
      title,
      subtitle,
      value: null,
      within: scope.map((place) => place.id),
      allowNew: false,
      onPick: (locationId) => {
        if (locationId) onPlace(locationId);
      },
    });
  };
  const move = (copyIds: string[], locationId: string) =>
    saveChange((db, actor) =>
      moveFromCheck(db, actor, id, copyIds, locationId),
    );
  const undo = (copyIds: string[]) =>
    saveChange((db, actor) => undoMoves(db, actor, id, copyIds));

  const add = (isbn13: string, title: string) => {
    if (reachable) {
      onSheet();
      router.push({
        pathname: "/confirm-to-add",
        params: { isbn: isbn13, locationId: id },
      });
      return;
    }
    askWhere(t("where"), title, (locationId) =>
      keepToAdd(localDb, {
        isbn13,
        destination: { kind: "library", locationId, format: null },
        scannedAt: Date.now(),
      }),
    );
  };

  const finish = () => {
    if (open === 0) {
      onFinish();
      return;
    }
    Alert.alert(t("finishTitle"), t("finishText", { count: open }), [
      { text: t("common:form.cancel"), style: "cancel" },
      { text: t("finish"), style: "destructive", onPress: onFinish },
    ]);
  };
  const scan = () => router.push({ pathname: "/shelf-scan", params: { id } });

  const renderLine = (line: ShelfLine) => {
    switch (line.type) {
      case "place":
        return <PlaceHeading name={placeName(line.locationId)} />;
      case "group": {
        const { group, count } = line;
        if (group !== "elsewhere") {
          return (
            <GroupHeading
              group={group}
              count={count}
              unfolded={hereUnfolded}
              onFold={() => setHereUnfolded(!hereUnfolded)}
            />
          );
        }
        const action =
          movedTogether.length > 0
            ? {
                label: t("undoAll"),
                onPress: () => {
                  undo(movedTogether);
                  onMovedTogether([]);
                },
              }
            : elsewhere.length > 1
              ? {
                  label: t("moveAll"),
                  onPress: () =>
                    askWhere(
                      t("whereAll"),
                      `${t("elsewhere")} · ${elsewhere.length}`,
                      (locationId) => {
                        move(elsewhere, locationId);
                        onMovedTogether(elsewhere);
                      },
                    ),
                }
              : undefined;
        return <GroupHeading group={group} count={count} action={action} />;
      }
      case "row": {
        const { row, isHere } = line;
        const { copy } = row;
        return (
          <CheckedBookRow
            check={check}
            line={line}
            waiting={copy !== null && waiting.has(copy.id)}
            onToggle={() => toggleRow(localDb, id, row)}
            clearPlace={() =>
              copy &&
              queueChange((db, actor) =>
                moveFromCheck(db, actor, id, [copy.id], null),
              )
            }
            putBack={() =>
              copy &&
              queueChange((db, actor) => undoMoves(db, actor, id, [copy.id]))
            }
            onMoveHere={(title) =>
              copy &&
              askWhere(t("where"), title, (locationId) =>
                move([copy.id], locationId),
              )
            }
            onAdd={(title) => row.isbn13 && add(row.isbn13, title)}
            onUndo={
              row.settled && !isHere && copy && !movedTogether.includes(copy.id)
                ? () => undo([copy.id])
                : undefined
            }
          />
        );
      }
    }
  };

  return (
    <>
      <Stack.Screen options={{ title: check.name }} />
      {!done && (
        <Toolbar placement="right">
          <Toolbar.Button onPress={finish}>{t("finish")}</Toolbar.Button>
        </Toolbar>
      )}
      <FlatList
        ref={list}
        data={lines}
        keyExtractor={(line) => line.key}
        renderItem={({ item }) => renderLine(item)}
        ListHeaderComponent={
          <Summary check={check} allHere={done && !hasDifferences} />
        }
        // The list counts its header as the first.
        stickyHeaderIndices={lines.flatMap((line, index) =>
          line.type === "row" ? [] : [index + 1],
        )}
        {...scroll}
        contentContainerStyle={[styles.content, { paddingBottom: 24 + room }]}
      />
      <View
        onLayout={({ nativeEvent }) => setBarHeight(nativeEvent.layout.height)}
        style={[
          styles.bar,
          {
            // The bar's background reaches the window's sides.
            marginLeft: -besideMargin(insets.left, pageMargin),
            marginRight: -besideMargin(insets.right, pageMargin),
            paddingLeft: Math.max(insets.left, pageMargin),
            paddingRight: Math.max(insets.right, pageMargin),
            paddingBottom: Math.max(insets.bottom, 12),
          },
        ]}
      >
        <View style={styles.buttons}>
          {done && (
            <BarButton
              label={t("keepScanning")}
              icon="barcode.viewfinder"
              iconOnly
              onPress={scan}
            />
          )}
          <View style={styles.main}>
            {done ? (
              <BarButton label={t("finish")} primary onPress={finish} />
            ) : (
              <BarButton
                label={t("keepScanning")}
                icon="barcode.viewfinder"
                primary
                onPress={scan}
              />
            )}
          </View>
        </View>
      </View>
    </>
  );
}

function Summary({ check, allHere }: { check: OpenCheck; allHere: boolean }) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("shelf-check");
  const { found, total } = check;
  const [, ...inside] = check.scope;
  return (
    <View style={styles.summary}>
      {total > 0 ? (
        <Text style={styles.count}>{t("progress", { found, total })}</Text>
      ) : (
        <Text style={styles.muted}>{t("expectedNone")}</Text>
      )}
      {inside.length > 0 && (
        <Text style={styles.muted}>
          {inside.map(({ name }) => name).join(", ")}
        </Text>
      )}
      {allHere && total > 0 && (
        <View style={styles.allHere}>
          <View style={styles.allHereSign}>
            <PlatformSymbol
              name="checkmark"
              size={34}
              color={colors.accent}
              contain
            />
          </View>
          <Text style={styles.allHereText}>{t("allHere")}</Text>
        </View>
      )}
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: {
      ...readableColumn,
      paddingTop: 8,
      paddingHorizontal: 16,
    },
    summary: { gap: 2 },
    count: {
      fontSize: 28,
      lineHeight: 34,
      fontWeight: "700",
      fontVariant: ["tabular-nums"],
      color: colors.ink,
    },
    muted: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    allHere: { alignItems: "center", gap: 16, paddingVertical: 28 },
    allHereSign: {
      width: 76,
      height: 76,
      borderRadius: 38,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.accentTint,
    },
    allHereText: {
      ...titleFont,
      textAlign: "center",
      fontSize: 22,
      lineHeight: 28,
      color: colors.ink,
    },
    bar: {
      paddingTop: 12,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      backgroundColor: colors.surface,
    },
    buttons: { ...readableColumn, flexDirection: "row", gap: 10 },
    main: { flex: 1 },
  }),
);

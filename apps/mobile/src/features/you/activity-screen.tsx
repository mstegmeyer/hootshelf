import { router, Stack, useNavigation } from "expo-router";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AccessibilityInfo,
  Alert,
  type GestureResponderEvent,
  type HostInstance,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSharedValue, withTiming } from "react-native-reanimated";
import { type Activity, listActivity } from "../../data/activity.ts";
import { getBook } from "../../data/library.ts";
import {
  discardRefused,
  discardStuck,
  type RefusedChange,
  retryStuck,
  type StuckChange,
} from "../../data/queue-list.ts";
import {
  bookIdForIsbn,
  removeToAdd,
  scanKey,
  type ToAddEntry,
} from "../../data/to-add.ts";
import { isToday, useFormat } from "../../format.ts";
import { localDb } from "../../local-db.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { getAdded, useAdded } from "../books/added.ts";
import { BookCover } from "../books/book-cover.tsx";
import { NoneBox } from "../books/section.tsx";
import {
  cancelDownload,
  type RunningTransfer,
  useTransfers,
} from "../downloads/files.ts";
import { useDescribeDestination } from "../scan/destination.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { useCard } from "../shell/card.ts";
import { openBook, openLibrary, rootPath } from "../shell/chosen-book.ts";
import { RowButton, TextButton } from "../shell/form-controls.tsx";
import { HeldRow } from "../shell/held-row.tsx";
import { readableColumn } from "../shell/layout.ts";
import { lingerMs, useLingering } from "../shell/lingering.ts";
import { drawnRows, rowAfter } from "../shell/lingering-places.ts";
import { PageScroll } from "../shell/page-scroll.tsx";
import { Arc } from "../shell/ring.tsx";
import { titleFont } from "../shell/title-font.ts";
import { Toolbar } from "../shell/toolbar";
import { useHeld } from "../sync/held.ts";
import {
  refresh,
  useAskWhenAway,
  usePullToRefresh,
  useServerReachable,
} from "../sync/refresh.ts";
import { attempt, reason, typedDetails } from "./change-words.ts";

type Row = Activity | { kind: "download"; transfer: RunningTransfer };

const sections = {
  refused: "notSent.title",
  stuck: "notSent.title",
  toAdd: "activity.scans",
  check: "activity.checks",
  download: "activity.downloads",
} as const;

function keyOf(row: Row) {
  switch (row.kind) {
    case "toAdd":
      return `toAdd:${row.entry.seq}`;
    case "check":
      return `check:${row.check.locationId}`;
    case "download":
      return `download:${row.transfer.fileId}`;
    default:
      return `${row.kind}:${row.change.id}`;
  }
}

type RowRef = (key: string) => (element: HostInstance | null) => void;

/** Everything that needs a look, each row until it is done with. */
export function ActivityScreen() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["sync", "scan"]);
  const { has } = useHeld();
  const activities = useLocalData((db) => listActivity(db, has));
  const transfers = useTransfers();
  const rows = useMemo<Row[]>(
    () => [
      ...activities,
      ...transfers.map((transfer) => ({
        kind: "download" as const,
        transfer,
      })),
    ],
    [activities, transfers],
  );
  // A row that comes in would move the others under a finger.
  const [known, setKnown] = useState<Set<string> | null>(null);
  const drawn = useMemo(() => drawnRows(rows, known, keyOf), [rows, known]);
  const shown = useLingering(drawn, keyOf);
  const holdRows = () => setKnown((last) => last ?? new Set(rows.map(keyOf)));
  // A scroll takes the touch over, which cancels it while the finger is down.
  const dragging = useRef(false);
  const touchEnded = (event: GestureResponderEvent) => {
    if (!dragging.current && event.nativeEvent.touches.length === 0) {
      setKnown(null);
    }
  };
  const reachable = useServerReachable();
  useAskWhenAway();
  const { refreshing, onRefresh } = usePullToRefresh();
  const scans = rows.filter(({ kind }) => kind === "toAdd").length;
  // Only what was added from here, not what the scanner added before.
  const [countBefore] = useState(() => getAdded().count);
  const added = useAdded();
  const navigation = useNavigation();

  const elements = useRef(new Map<string, HostInstance>());
  const rowRef: RowRef = (key) => (element) => {
    if (element) elements.current.set(key, element);
    else elements.current.delete(key);
  };
  const emptyText = useRef<HostInstance>(null);
  // What was pressed goes, and with it the screen reader's place.
  const focusAfter = (before: Row[], key: string) => {
    const keys = before.map(keyOf);
    const next = rowAfter(
      keys,
      key,
      new Set(keys.filter((other) => other !== key)),
    );
    setTimeout(() => {
      const element = next ? elements.current.get(next) : emptyText.current;
      if (element) {
        AccessibilityInfo.sendAccessibilityEvent(element, "focus");
      }
    }, lingerMs + 50);
  };

  // A scan goes when its time to undo has run out, or on the sheet that adds
  // it, which covers this page: then the place moves once this is in front.
  const rowsBefore = useRef(rows);
  const whenInFront = useRef<() => void>(null);
  useEffect(() => {
    const before = rowsBefore.current;
    rowsBefore.current = rows;
    const now = new Set(rows.map(keyOf));
    const finished = before.findLast(
      (row) => row.kind === "toAdd" && !now.has(keyOf(row)),
    );
    if (!finished) return;
    const stayed = before.filter(
      (row) => row === finished || now.has(keyOf(row)),
    );
    const move = () => focusAfter(stayed, keyOf(finished));
    if (navigation.isFocused()) move();
    else whenInFront.current = move;
  });
  useEffect(
    () =>
      navigation.addListener("focus", () => {
        whenInFront.current?.();
        whenInFront.current = null;
      }),
    [navigation],
  );

  return (
    <>
      <Stack.Screen options={{ title: t("activity.title") }} />
      <Toolbar placement="right">
        {/* All of the sheet: the way back is the one to "You". */}
        <Toolbar.Button
          variant="done"
          onPress={() => navigation.getParent()?.goBack()}
        >
          {t("scan:done")}
        </Toolbar.Button>
      </Toolbar>
      <PageScroll
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
        onTouchStart={holdRows}
        onTouchEnd={touchEnded}
        onTouchCancel={touchEnded}
        onScrollBeginDrag={() => {
          dragging.current = true;
          holdRows();
        }}
        onScrollEndDrag={() => {
          dragging.current = false;
          setKnown(null);
        }}
      >
        {added.count > countBefore && added.message && (
          <Text style={styles.added}>{added.message}</Text>
        )}
        {shown.length === 0 && (
          <View ref={emptyText} accessible>
            <NoneBox text={t("activity.empty")} />
          </View>
        )}
        {shown.map(({ item, gone }, index) => {
          const key = keyOf(item);
          const heading = sections[item.kind];
          const before = shown[index - 1];
          return (
            <View key={key} style={styles.group}>
              {(!before || sections[before.item.kind] !== heading) && (
                <>
                  <Text accessibilityRole="header" style={styles.heading}>
                    {t(heading)}
                  </Text>
                  {item.kind === "toAdd" && !reachable && <NeedsServerHint />}
                  {item.kind === "toAdd" && scans > 1 && (
                    <RowButton
                      primary
                      label={t("scan:toAdd.addAll", { count: scans })}
                      disabled={!reachable}
                      onPress={() => router.push("/pile")}
                    />
                  )}
                </>
              )}
              {/* Left unseen, so that the row below stays where it is. */}
              <View
                style={gone && styles.gone}
                pointerEvents={gone ? "none" : "auto"}
                accessibilityElementsHidden={gone}
                importantForAccessibility={
                  gone ? "no-hide-descendants" : "auto"
                }
              >
                <ActivityRow
                  row={item}
                  reachable={reachable}
                  nameRef={rowRef(key)}
                  onDone={() => focusAfter(rows, key)}
                />
              </View>
            </View>
          );
        })}
      </PageScroll>
    </>
  );
}

type RowProps = {
  nameRef: (element: HostInstance | null) => void;
  onDone: () => void;
};

function ActivityRow({
  row,
  reachable,
  ...props
}: RowProps & { row: Row; reachable: boolean }) {
  switch (row.kind) {
    case "refused":
      return <Refused change={row.change} {...props} />;
    case "stuck":
      return <Stuck change={row.change} {...props} />;
    case "toAdd":
      return (
        <Scan entry={row.entry} reachable={reachable} nameRef={props.nameRef} />
      );
    case "check":
      return <Check check={row.check} nameRef={props.nameRef} />;
    case "download":
      return <Download transfer={row.transfer} {...props} />;
  }
}

/** A shelf check that was left, said as its shelf says it. */
function Check({
  check,
  nameRef,
}: {
  check: Extract<Activity, { kind: "check" }>["check"];
  nameRef: (element: HostInstance | null) => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("shelf-check");
  const progress = check.total > 0 ? t("progress", check) : null;
  const goOn = () => {
    // As a book does from here: "You" closes, and the shelf lies below.
    openLibrary();
    router.push({
      pathname: "/shelf-check",
      params: { id: check.locationId },
    });
  };
  return (
    <Card
      nameRef={nameRef}
      label={[check.name, progress, t("continue")]}
      actions={[]}
      onOpen={goOn}
    >
      <View>
        <Text style={styles.title}>{check.name}</Text>
        {progress && <Text style={styles.muted}>{progress}</Text>}
      </View>
      <View style={styles.actions}>
        <RowButton primary label={t("continue")} onPress={goOn} />
      </View>
    </Card>
  );
}

/** One element to a screen reader, with what its buttons do as its actions. */
function Card({
  nameRef,
  label,
  actions,
  onOpen,
  children,
}: {
  nameRef: (element: HostInstance | null) => void;
  label: (string | false | null | undefined)[];
  actions: { label: string; run: () => void }[];
  onOpen?: () => void;
  children: ReactNode;
}) {
  const styles = useThemed(themedStyles);
  return (
    <View
      ref={nameRef}
      accessible
      accessibilityRole={onOpen ? "link" : undefined}
      accessibilityLabel={label.filter(Boolean).join(", ")}
      accessibilityActions={[
        ...(onOpen ? [{ name: "activate" }] : []),
        ...actions.map((action) => ({
          name: action.label,
          label: action.label,
        })),
      ]}
      onAccessibilityAction={({ nativeEvent }) => {
        if (nativeEvent.actionName === "activate") onOpen?.();
        actions.find(({ label }) => label === nativeEvent.actionName)?.run();
      }}
      style={[styles.card, useCard()]}
    >
      {children}
    </View>
  );
}

function Refused({ change, ...props }: RowProps & { change: RefusedChange }) {
  const { t } = useTranslation(["sync", "reading", "common"]);
  const format = useFormat();
  const duration = useLocalData((db) =>
    change.book ? getBook(db, change.book.id)?.duration : undefined,
  );
  return (
    <Change
      {...props}
      change={change}
      why={reason(t, change, duration ? format.length(duration) : "")}
      onDiscard={() => discardRefused(localDb, change.id)}
    />
  );
}

function Stuck({ change, ...props }: RowProps & { change: StuckChange }) {
  const { t } = useTranslation("sync");
  return (
    <Change
      {...props}
      change={change}
      why={t("notSent.stuck.reason", {
        count: change.failures,
        code: change.error.code,
      })}
      onDiscard={() => {
        discardStuck(localDb, change.id);
        // The next pull takes back what the change showed.
        refresh();
      }}
      onTryAgain={() => {
        retryStuck(localDb, change.id);
        refresh();
      }}
    />
  );
}

function Change({
  change,
  why,
  onDiscard,
  onTryAgain,
  nameRef,
  onDone,
}: RowProps & {
  change: RefusedChange;
  why: string;
  onDiscard: () => void;
  onTryAgain?: () => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation([
    "sync",
    "reading",
    "loans",
    "statistics",
    "marks",
    "library",
    "common",
  ]);
  const format = useFormat();
  const made = isToday(change.queuedAt)
    ? t("notSent.madeToday", { time: format.time(change.queuedAt) })
    : t("notSent.madeOn", { date: format.dateTime(change.queuedAt) });
  const title = change.book
    ? change.kind === "markPut" || change.kind === "markDelete"
      ? t(
          change.passage === null ? "marks:notSent" : "marks:notSentHighlight",
          { title: change.book.title },
        )
      : change.book.title
    : change.kind === "goal"
      ? t("statistics:goal.dialogTitle", { year: change.year })
      : "";
  const what = attempt(t, format.day, change);
  const details = typedDetails(t, format, change).filter(({ value }) => value);
  const book = change.book;
  const open = book
    ? () => {
        openLibrary();
        openBook(rootPath.library, book.id);
      }
    : undefined;
  const tryAgain =
    onTryAgain &&
    (() => {
      onDone();
      onTryAgain();
    });
  const discard = () =>
    Alert.alert(
      t("notSent.discardTitle"),
      t("notSent.discardMessage", { change: `${title}\n${what}` }),
      [
        { text: t("common:form.cancel"), style: "cancel" },
        {
          text: t("notSent.discard"),
          style: "destructive",
          onPress: () => {
            onDone();
            onDiscard();
          },
        },
      ],
    );

  return (
    <Card
      nameRef={nameRef}
      label={[
        title,
        what,
        made,
        ...details.map(({ label, value }) => `${label}: ${value}`),
        why,
      ]}
      actions={[
        ...(tryAgain ? [{ label: t("notSent.tryAgain"), run: tryAgain }] : []),
        { label: t("notSent.discard"), run: discard },
      ]}
      onOpen={open}
    >
      <Pressable
        disabled={!open}
        onPress={open}
        style={({ pressed }) => [styles.details, pressed && styles.pressed]}
      >
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.text}>{what}</Text>
        <Text style={styles.muted}>{made}</Text>
      </Pressable>
      {details.map(({ label, value }) => (
        <View key={label}>
          <Text style={styles.muted}>{label}</Text>
          <Text selectable style={styles.text}>
            {value}
          </Text>
        </View>
      ))}
      <Text style={styles.reason}>{why}</Text>
      <View style={styles.actions}>
        {tryAgain && (
          <TextButton label={t("notSent.tryAgain")} onPress={tryAgain} />
        )}
        <TextButton label={t("notSent.discard")} danger onPress={discard} />
      </View>
    </Card>
  );
}

function Scan({
  entry,
  reachable,
  nameRef,
}: {
  entry: ToAddEntry;
  reachable: boolean;
  nameRef: (element: HostInstance | null) => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["sync", "scan"]);
  const format = useFormat();
  const describe = useDescribeDestination();
  const { hold } = useHeld();
  const book = useLocalData((db) => {
    const id = bookIdForIsbn(db, entry.isbn13);
    return id ? getBook(db, id) : null;
  });
  const undoFocus = useRef<HostInstance>(null);
  const isbn = t("scan:offline.isbn", { isbn: entry.isbn13 });
  const name = book?.title ?? isbn;
  const destination = describe(entry.destination);
  const scanned = isToday(entry.scannedAt)
    ? t("scan:toAdd.scannedToday", { time: format.time(entry.scannedAt) })
    : t("scan:toAdd.scannedOn", { date: format.dateTime(entry.scannedAt) });
  const add = () =>
    router.push({
      pathname: "/add-book",
      params: { entry: entry.seq },
    });
  const remove = () =>
    hold({
      keys: [scanKey(entry.seq)],
      name,
      send: async () => removeToAdd(localDb, entry.seq),
      refresh: null,
    });

  return (
    <HeldRow
      held={scanKey(entry.seq)}
      label={t("activity.removed", { name })}
      nameRef={undoFocus}
      undoRef={nameRef}
      slimStyle={styles.slim}
    >
      <Card
        nameRef={(element) => {
          undoFocus.current = element;
          nameRef(element);
        }}
        label={[name, book && isbn, destination, scanned]}
        actions={[
          ...(reachable ? [{ label: t("activity.add"), run: add }] : []),
          { label: t("activity.remove"), run: remove },
        ]}
      >
        <View style={styles.beside}>
          {book && (
            <BookCover
              id={book.id}
              title={book.title}
              authors={[]}
              thumbnailUrl={book.thumbnailUrl}
              size="spine"
              width={34}
            />
          )}
          <View style={styles.grow}>
            <Text style={styles.title}>{name}</Text>
            {book && <Text style={styles.muted}>{isbn}</Text>}
            <Text style={styles.text}>{destination}</Text>
            <Text style={styles.muted}>{scanned}</Text>
          </View>
        </View>
        <View style={styles.actions}>
          <TextButton label={t("activity.remove")} danger onPress={remove} />
          <RowButton
            label={t("activity.add")}
            disabled={!reachable}
            onPress={add}
          />
        </View>
      </Card>
    </HeldRow>
  );
}

const ringBox = 28;

function Download({
  transfer: { fileId, title, progress },
  nameRef,
  onDone,
}: RowProps & { transfer: RunningTransfer }) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["reading", "common"]);
  const format = useFormat();
  const share = useSharedValue(progress);
  useEffect(() => {
    share.value = withTiming(progress);
  }, [progress, share]);
  const percent = t("reading:percent", {
    percent: format.number(Math.floor(progress * 100)),
  });
  const cancel = () => {
    onDone();
    cancelDownload(fileId);
  };

  return (
    <Card
      nameRef={nameRef}
      label={[title, percent]}
      actions={[{ label: t("common:form.cancel"), run: cancel }]}
    >
      <View style={styles.download}>
        <View style={styles.ring}>
          <View style={[StyleSheet.absoluteFill, styles.track]} />
          <Arc share={share} color={colors.accent} size={ringBox} line={3} />
        </View>
        <View style={styles.grow}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.muted}>{percent}</Text>
        </View>
        <RowButton label={t("common:form.cancel")} onPress={cancel} />
      </View>
    </Card>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: { ...readableColumn, padding: 16, gap: 12 },
    added: { fontSize: 15, lineHeight: 22, color: colors.accent },
    group: { gap: 12 },
    heading: {
      marginTop: 8,
      ...titleFont,
      fontSize: 20,
      lineHeight: 26,
      color: colors.ink,
    },
    gone: { opacity: 0 },
    pressed: { opacity: 0.5 },
    slim: { paddingHorizontal: 16 },
    card: { paddingVertical: 14, paddingHorizontal: 16, gap: 8 },
    details: { gap: 2 },
    beside: { flexDirection: "row", gap: 14 },
    grow: { flexGrow: 1, flexShrink: 1, flexBasis: 130, gap: 2 },
    title: {
      ...titleFont,
      fontSize: 17,
      lineHeight: 22,
      color: colors.ink,
    },
    text: { fontSize: 15, lineHeight: 20, color: colors.ink },
    muted: {
      fontSize: 13,
      lineHeight: 18,
      color: colors.inkMuted,
      fontVariant: ["tabular-nums"],
    },
    reason: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: "500",
      color: colors.danger,
    },
    actions: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      justifyContent: "flex-end",
      columnGap: 24,
      rowGap: 8,
    },
    // The button goes below where large words leave no room beside them.
    download: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      columnGap: 14,
      rowGap: 8,
    },
    ring: { width: ringBox, height: ringBox },
    track: {
      borderRadius: ringBox / 2,
      borderWidth: 3,
      borderColor: colors.border,
    },
  }),
);

import { router, useNavigation } from "expo-router";
import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Pressable,
  ScrollView,
  type StyleProp,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native";
import Animated, {
  FadeInUp,
  LayoutAnimationConfig,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { listLocations } from "../../data/locations.ts";
import type { ToAddDestination } from "../../data/schema.ts";
import { listToAdd, markToAdd, scanKey } from "../../data/to-add.ts";
import { localDb } from "../../local-db.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { cardStanding, withMade } from "../add/adding.ts";
import { EditionChoice } from "../add/edition-choice.tsx";
import { useStandingWords } from "../add/standing-words.ts";
import { placeName } from "../add/whose.tsx";
import {
  type BookMatch,
  type Candidate,
  fromCandidate,
  lookupIsbn,
  useAddBook,
  useBookErrorMessage,
} from "../books/add-book-flow.ts";
import { coverPlace } from "../books/cover-place.ts";
import { useChosenName } from "../contacts/person-picker.tsx";
import { showShelfAt } from "../library/library-view.ts";
import { Plank } from "../library/plank.tsx";
import { errorCode } from "../server/call.ts";
import { useSession } from "../session/session.ts";
import { ActionButton } from "../shell/action-button.tsx";
import { showActionMenu } from "../shell/action-menu";
import { announce, useAnnounce } from "../shell/announce.tsx";
import { rootPath } from "../shell/chosen-book.ts";
import { feel } from "../shell/feel.ts";
import {
  buttonSpring,
  PrimaryButton,
  TextButton,
} from "../shell/form-controls.tsx";
import { largeTextScale, readableColumn } from "../shell/layout.ts";
import { useCardSides } from "../shell/side-space.tsx";
import { PlatformSymbol } from "../shell/symbol.tsx";
import { useAction } from "../shell/use-action.ts";
import { useHeld } from "../sync/held.ts";
import {
  refreshCopy,
  useServerReachable,
  useSyncState,
} from "../sync/refresh.ts";
import { toDestination, toOwnership } from "./destination.ts";
import {
  buttonWords,
  commonDestination,
  dropsByItself,
  editionOf,
  isYours,
  type PileEntry,
  pileListHeight,
  spineShape,
} from "./pile-rules.ts";
import {
  chooseEdition,
  dropOwned,
  entryKey,
  isShelving,
  keepOneMore,
  nextOwnership,
  oneMore,
  openPile,
  ownershipOf,
  pileLookups,
  putBack,
  retryLookups,
  shelvePile,
  takeOff,
  tellRun,
  usePileState,
} from "./pile-store.ts";
import { AskEdition, sendEntry } from "./shelve.ts";

/** How long a run's last answer stays to be seen before the pile closes. */
const closingMs = 800;

const lookupAgainMs = 15_000;

const drop = FadeInUp.springify()
  .stiffness(buttonSpring.stiffness)
  .damping(buttonSpring.damping);

/**
 * The tray with the scanned books that are not added yet, and the button that
 * puts all of them on the shelf. On its own, without the camera, too.
 */
export function Pile({
  children,
  style,
  hasCamera = true,
  inSheet = false,
}: {
  /** Above everything else, such as why there is no camera. */
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Without one, nothing is asked to be held in a frame. */
  hasCamera?: boolean;
  /** In a sheet that is as high as the tray, which then sizes its own list. */
  inSheet?: boolean;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["scan", "add", "books", "common"]);
  const insets = useSafeAreaInsets();
  const sides = useCardSides(18);
  const { fontScale, height: windowHeight } = useWindowDimensions();
  const navigation = useNavigation();
  const reachable = useServerReachable();
  const errorMessage = useBookErrorMessage();
  const standingWords = useStandingWords();
  const userId = useSession().user?.id ?? "";
  const places = useLocalData(listLocations);
  const { has } = useHeld();
  const rows = useLocalData(listToAdd).filter(({ seq }) => !has(scanKey(seq)));
  const state = usePileState();
  const { syncedAt } = useSyncState();
  const flow = useAddBook({ onAdded: () => {} });
  const [footHeight, setFootHeight] = useState(0);
  /** The number of books the run under way started with. */
  const [sending, setSending] = useState<number | null>(null);

  const entries = rows.map((row) => {
    const key = entryKey(row);
    const answer = state.answers.get(key);
    const candidate =
      answer && "found" in answer
        ? withMade(localDb, userId, answer.found)
        : null;
    const chosen = state.chosen.get(key);
    const edition = candidate && editionOf(candidate, chosen);
    const match = edition?.match;
    // Kept on purpose, and the household has it: it waits for a word.
    const yours =
      !!match &&
      isYours(match, row.destination) &&
      !dropsByItself(match, row.destination);
    return { row, key, answer, candidate, chosen, edition, yours };
  });
  const sendable = entries.filter(({ yours }) => !yours);
  const common = commonDestination(
    (sendable.length > 0 ? sendable : entries).map(
      ({ row }) => row.destination,
    ),
  );
  // Where everything goes; null where it differs.
  const destination: ToAddDestination | null =
    common === undefined
      ? toDestination(nextOwnership(state.ownership))
      : common;
  const ownership = destination && ownershipOf(destination);
  const person = useChosenName(ownership?.person ?? null);
  const placeOf = (locationId: string | null) =>
    placeName(places.find(({ id }) => id === locationId));
  const place = ownership ? placeOf(ownership.locationId) : undefined;
  type Entry = (typeof entries)[number];

  const isUnknown = ({ answer }: Entry) =>
    !!answer &&
    "error" in answer &&
    errorCode(answer.error) === "metadata_not_found";
  const titleOf = ({ candidate, row }: Entry) =>
    candidate?.title ?? t("offline.isbn", { isbn: row.isbn13 });
  const reasonOf = (entry: Entry) => {
    if (entry.yours) return t("pile.yours", { title: titleOf(entry) });
    const error =
      state.failures.get(entry.key) ??
      (entry.answer && "error" in entry.answer ? entry.answer.error : null);
    if (!error) return null;
    if (error instanceof AskEdition) return t("add:edition.choose");
    if (errorCode(error) === "metadata_not_found")
      return t("books:lookup.notFound");
    return errorMessage(error);
  };
  const enterByHand = ({ row }: Entry) =>
    router.push({
      pathname: "/add-book",
      params: { entry: String(row.seq), tab: "manual" },
    });

  useEffect(openPile, []);

  useEffect(() => {
    for (const { row, key, answer } of entries) {
      if (!answer) {
        if (reachable) pileLookups.ask(key, row.isbn13);
      } else if (
        !reachable &&
        "error" in answer &&
        errorCode(answer.error) !== "metadata_not_found"
      ) {
        // Asked again once the server answers.
        pileLookups.forget(key);
      }
    }
    if (isShelving()) return;
    const owned = entries.flatMap(({ edition, row }) =>
      edition?.match && dropsByItself(edition.match, row.destination)
        ? [{ entry: row, match: edition.match }]
        : [],
    );
    if (owned.length > 0) {
      feel("failed");
      dropOwned(owned);
    }
  });

  const failing = entries.some(
    (entry) => !!entry.answer && "error" in entry.answer && !isUnknown(entry),
  );
  useEffect(() => {
    if (!failing) return;
    const timer = setTimeout(retryLookups, lookupAgainMs);
    return () => clearTimeout(timer);
  }, [failing]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: each refresh asks again
  useEffect(retryLookups, [syncedAt]);

  const addOne = async (
    entry: PileEntry,
    candidate: Candidate,
    match: BookMatch | null,
  ) => {
    const owned = toOwnership(entry.destination);
    // A place deleted since the scan.
    const locationId = places.some(({ id }) => id === owned.locationId)
      ? owned.locationId
      : null;
    const target = {
      ...owned,
      locationId,
      format: owned.format ?? candidate.format,
    };
    const made = await flow.send(
      match
        ? { kind: "match", match, isbn13: candidate.isbn13, owned: target }
        : {
            kind: "create",
            owned: target,
            payload: {
              ...fromCandidate(candidate),
              ...(candidate.series && {
                seriesName: candidate.series.name,
                seriesPosition: candidate.series.position,
              }),
            },
          },
    );
    return { newBook: false, copyIds: [], files: [], ...made };
  };

  /** "4 books on Big shelf" and the like. */
  const words = (count: number) => {
    if (ownership?.kind === "reading-list") return t("pile.wished", { count });
    if (ownership?.kind === "borrowed")
      return t("pile.lent", { count, person: person ?? "" });
    return place ? t("pile.on", { count, place }) : t("pile.added", { count });
  };

  const leave = (to: ToAddDestination | null) => {
    if (to?.kind === "library" && to.locationId) {
      showShelfAt(to.locationId);
      router.dismissTo(rootPath.library);
    } else {
      router.back();
    }
  };

  const add = useAction({
    run: async () => {
      setSending(sendable.length);
      const run = await shelvePile(
        sendable.map(({ row, candidate, chosen }) => ({
          ...row,
          candidate,
          chosen,
        })),
        (entry) =>
          sendEntry(entry, {
            lookup: async (isbn13) =>
              withMade(localDb, userId, await lookupIsbn(isbn13)),
            add: (candidate, match) => addOne(entry, candidate, match),
            copied: refreshCopy,
            mark: (seq, had) => markToAdd(localDb, seq, had),
          }),
        words,
        destination,
      );
      if (run.failed > 0)
        throw new Error(t("pile.failed", { count: run.failed }));
      setTimeout(() => {
        // Not past what has been opened or scanned meanwhile. Closing tells
        // what was added; staying, the tray does.
        if (navigation.isFocused() && listToAdd(localDb).length === 0) {
          leave(run.destination);
        } else void tellRun();
      }, closingMs);
    },
    // The button starts over, with "Try 2 again".
    isFinal: () => true,
    errorMessage: (error) => error.message,
  });

  // A run that went on while the scanner was closed shows its ring again.
  const { press, phase } = add;
  useEffect(() => {
    if (isShelving()) press();
  }, [press]);

  // The words of a run stay as they were while it goes.
  const count =
    phase === "idle" ? sendable.length : (sending ?? sendable.length);
  const [button, named] = buttonWords({
    destination,
    count,
    failed: sendable.filter(({ key }) => state.failures.has(key)).length,
    reachable,
    person: person ?? null,
  });
  const idle = t(`pile.${button}`, { count, person: named.person ?? "" });

  const put = () => {
    const nameless = sendable.some(
      ({ row }) =>
        row.destination.kind === "borrowed" &&
        "name" in row.destination.contact &&
        !row.destination.contact.name,
    );
    if (nameless) {
      feel("failed");
      router.push({ pathname: "/scan-place", params: { missing: "1" } });
      return;
    }
    press();
  };

  const asking = entries.find(
    ({ edition }) => edition && edition.match === undefined,
  );
  const failedOne = sendable.find(({ key }) => state.failures.has(key));
  const yours = entries.find((entry) => entry.yours);
  const standingOf = (match: BookMatch) => {
    const standing = cardStanding(match.book.id, match, []);
    return (
      standing && t("pile.notAgain", { standing: standingWords(standing) })
    );
  };

  const told = (): {
    title: string;
    line?: string | null;
    action?: { label: string; onPress: () => void };
  } => {
    const now = state.told;
    if (failedOne && !now) {
      return { title: titleOf(failedOne), line: reasonOf(failedOne) };
    }
    switch (now?.kind) {
      case "notIsbn":
        return { title: t("notIsbn") };
      case "onPile":
        return { title: t("pile.onStack") };
      case "removed":
        return {
          title: t("pile.off", { title: now.title }),
          action: {
            label: t("common:action.undo"),
            onPress: () => putBack(now.entry),
          },
        };
      case "owned": {
        const { dropped } = now;
        const [first] = dropped;
        const titles = dropped.map(({ match }) => match?.book.title ?? "");
        if (dropped.length > 1) {
          return {
            title: t("pile.yoursMany", { count: dropped.length }),
            line: t("pile.notAgain", { standing: titles.join(", ") }),
            action: {
              label: t("pile.oneMoreEach"),
              onPress: () => oneMore(dropped),
            },
          };
        }
        return {
          title: t("pile.yours", { title: titles[0] ?? "" }),
          line: first?.match ? standingOf(first.match) : null,
          action: { label: t("pile.oneMore"), onPress: () => oneMore(dropped) },
        };
      }
      case "scanned": {
        const entry = entries.find(({ key }) => key === now.key);
        if (!entry) break;
        const title = titleOf(entry);
        if (isUnknown(entry)) {
          return {
            title,
            line: t("books:lookup.notFound"),
            action: {
              label: t("enterByHand"),
              onPress: () => enterByHand(entry),
            },
          };
        }
        const author = entry.candidate?.authors.join(", ");
        if (entry.candidate) {
          return {
            title,
            line: author ? t("pile.next", { author }) : t("pile.nextNobody"),
          };
        }
        return {
          title,
          line:
            entry.answer && "looking" in entry.answer
              ? t("pile.looking")
              : t("pile.nextNobody"),
        };
      }
    }
    return hasCamera
      ? { title: t("pile.hold"), line: t("pile.lands") }
      : { title: "" };
  };
  const { title, line, action } = told();
  const spoken = asking
    ? `${t("add:edition.ask")} ${titleOf(asking)}`
    : state.told !== null && [title, line].filter(Boolean).join(". ");
  // Every scan is spoken, also where its words are those of the one before.
  // biome-ignore lint/correctness/useExhaustiveDependencies: told says that something happened
  useEffect(() => {
    if (spoken) announce(spoken);
  }, [spoken, state.told]);
  useAnnounce(yours && reasonOf(yours));
  useAnnounce(state.report?.message);

  const keepOne = ({ row, edition }: Entry) => {
    if (!isShelving() && edition?.match) {
      keepOneMore({ entry: row, match: edition.match });
    }
  };
  const remove = (entry: Entry) => {
    // One that may be on its way stays.
    if (!isShelving()) takeOff(entry.row, titleOf(entry));
  };

  const menu = (entry: Entry) => {
    // One that is on its way stays.
    if (isShelving()) return;
    showActionMenu({
      title: titleOf(entry),
      message: reasonOf(entry) ?? undefined,
      cancel: t("common:form.cancel"),
      actions: [
        ...(entry.yours
          ? [{ label: t("pile.oneMore"), onPress: () => keepOne(entry) }]
          : []),
        ...(isUnknown(entry)
          ? [{ label: t("enterByHand"), onPress: () => enterByHand(entry) }]
          : []),
        { label: t("pile.takeOff"), onPress: () => remove(entry) },
      ],
    });
  };

  const pill = !ownership
    ? t("pile.places")
    : ownership.kind === "reading-list"
      ? t("add:whose.wishlist")
      : ownership.kind === "borrowed"
        ? (person ?? t("books:add.borrowedShort"))
        : (place ?? t("add:whose.without"));

  const spines = entries.map((entry, index) => {
    const reason = reasonOf(entry);
    return {
      entry,
      shape: spineShape(entry.candidate?.pageCount ?? null, index),
      why: !entry.candidate || entry.yours ? reason : null,
      reason,
    };
  });
  const listHeight = pileListHeight(
    spines.map(({ shape, why }) => ({
      height: shape.height,
      lines: why ? 3 : 1,
    })),
    fontScale,
    windowHeight,
  );

  return (
    <View
      style={[
        styles.tray,
        !inSheet && {
          maxHeight: fontScale > largeTextScale ? "50%" : "70%",
        },
        style,
      ]}
    >
      {/* iOS stretches a scroll view that leads the sheet to all of it. */}
      {inSheet && <View collapsable={false} />}
      <ScrollView
        style={[
          styles.scroll,
          inSheet && {
            maxHeight: windowHeight - insets.top - footHeight - 24,
          },
        ]}
        contentContainerStyle={[styles.content, sides]}
        nestedScrollEnabled
      >
        {children}
        {asking?.candidate && asking.edition ? (
          <>
            <EditionChoice
              candidate={asking.candidate}
              matches={asking.edition.choices}
              value={undefined}
              onChoose={(id) => chooseEdition(asking.key, id)}
            />
            <TextButton
              label={t("pile.takeOff")}
              onPress={() => remove(asking)}
            />
          </>
        ) : title ? (
          <View style={styles.told}>
            <Text style={styles.title}>{title}</Text>
            {!!line && <Text style={styles.line}>{line}</Text>}
            {action && <TextButton {...action} />}
          </View>
        ) : null}
        {yours?.edition?.match && (
          <View>
            <Text style={styles.title}>{reasonOf(yours)}</Text>
            <Text style={styles.line}>{standingOf(yours.edition.match)}</Text>
            <TextButton
              label={t("pile.oneMore")}
              onPress={() => keepOne(yours)}
            />
            <TextButton
              label={t("pile.takeOff")}
              onPress={() => remove(yours)}
            />
          </View>
        )}
        <View>
          <ScrollView
            style={[
              styles.pile,
              inSheet && {
                height: listHeight,
                minHeight: listHeight,
                maxHeight: listHeight,
              },
            ]}
            contentContainerStyle={styles.spines}
            accessibilityRole="list"
            accessibilityLabel={t("pile.label")}
            nestedScrollEnabled
          >
            <LayoutAnimationConfig skipEntering>
              {spines
                .map(({ entry, shape, reason, why }) => {
                  const { candidate, key, row } = entry;
                  const { backgroundColor, color } = coverPlace(
                    candidate?.isbn13 ?? row.isbn13,
                    null,
                  );
                  return (
                    <Animated.View key={key} entering={drop}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={[titleOf(entry), reason]
                          .filter(Boolean)
                          .join(", ")}
                        accessibilityActions={[
                          { name: "takeOff", label: t("pile.takeOff") },
                        ]}
                        onAccessibilityAction={() => remove(entry)}
                        onPress={() => menu(entry)}
                        style={[
                          styles.spine,
                          {
                            width: shape.width,
                            minHeight: shape.height,
                            transform: [{ translateX: shape.shift }],
                            backgroundColor,
                          },
                        ]}
                      >
                        <Text
                          style={[styles.spineTitle, { color }]}
                          numberOfLines={1}
                        >
                          {titleOf(entry)}
                        </Text>
                        {why && (
                          <Text
                            style={[styles.spineTitle, { color }]}
                            numberOfLines={2}
                          >
                            {why}
                          </Text>
                        )}
                      </Pressable>
                    </Animated.View>
                  );
                })
                .reverse()}
            </LayoutAnimationConfig>
          </ScrollView>
          <View style={styles.board}>
            <Plank />
          </View>
        </View>
      </ScrollView>
      <View
        onLayout={({ nativeEvent }) => setFootHeight(nativeEvent.layout.height)}
        style={[
          styles.foot,
          sides,
          { paddingBottom: Math.max(insets.bottom, 18) },
        ]}
      >
        {state.report && (
          <View style={styles.actions}>
            <Text style={[styles.line, styles.reported]}>
              {state.report.message}
            </Text>
            {state.report.undo && (
              <TextButton
                label={t("common:action.undo")}
                onPress={state.report.undo}
              />
            )}
          </View>
        )}
        {!reachable && <Text style={styles.line}>{t("pile.waits")}</Text>}
        <View
          style={[styles.actions, fontScale > largeTextScale && styles.stacked]}
        >
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              if (!isShelving()) router.push("/scan-place");
            }}
            style={styles.pill}
          >
            <PlatformSymbol
              name="mappin"
              size={18}
              color={styles.title.color}
            />
            <Text style={styles.pillText}>{pill}</Text>
            <PlatformSymbol
              name="chevron.down"
              size={14}
              color={styles.title.color}
            />
          </Pressable>
          {count > 0 &&
            (reachable ? (
              <ActionButton
                action={{ ...add, press: put }}
                words={{ idle, done: t("common:form.done") }}
                style={styles.button}
              />
            ) : (
              <PrimaryButton label={idle} onPress={() => router.back()} />
            ))}
        </View>
      </View>
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    tray: {
      ...readableColumn,
      flexShrink: 1,
      borderTopLeftRadius: 30,
      borderTopRightRadius: 30,
      backgroundColor: colors.surface,
    },
    scroll: { flexGrow: 0, flexShrink: 1 },
    content: { gap: 12, paddingTop: 18 },
    told: { minHeight: 50 },
    title: {
      fontSize: 17,
      lineHeight: 22,
      fontWeight: "600",
      color: colors.ink,
    },
    line: { fontSize: 15, lineHeight: 20, color: colors.inkMuted },
    // Four spines and a half: from five on it scrolls.
    pile: { minHeight: 104, maxHeight: 152 },
    spines: {
      flexGrow: 1,
      justifyContent: "flex-end",
      alignItems: "center",
      gap: 1,
    },
    spine: {
      maxWidth: "100%",
      justifyContent: "center",
      paddingHorizontal: 12,
      borderRadius: 3,
    },
    spineTitle: {
      fontSize: 13,
      lineHeight: 18,
      fontWeight: "600",
      textAlign: "center",
    },
    board: { width: 290, maxWidth: "100%", alignSelf: "center" },
    foot: { gap: 8, paddingTop: 12 },
    actions: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    reported: { flex: 1 },
    stacked: { flexDirection: "column", alignItems: "stretch" },
    pill: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      minHeight: 44,
      flexShrink: 1,
      paddingHorizontal: 14,
      borderRadius: 22,
      backgroundColor: colors.raised,
    },
    pillText: {
      flexShrink: 1,
      fontSize: 15,
      lineHeight: 20,
      color: colors.ink,
    },
    button: { minHeight: 54 },
  }),
);

import { fromIsoDate, localTimeZone } from "@hootshelf/core";
import { useQueryClient } from "@tanstack/react-query";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  type HouseholdActivityEvent,
  listHouseholdActivity,
  listHouseholdCurrent,
} from "../../data/reading.ts";
import { useFormat } from "../../format.ts";
import { fonts } from "../../theme.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { BookCover } from "../books/book-cover.tsx";
import { Section } from "../books/section.tsx";
import { useMiniPlayerInset } from "../player/mini-player.tsx";
import { useSession } from "../session/session.ts";
import { openBook } from "../shell/chosen-book.ts";
import { SegmentedControl } from "../shell/segmented-control.tsx";
import { TwoPane } from "../shell/two-pane.tsx";
import { NotLoaded } from "../sync/not-loaded.tsx";
import {
  useLoadState,
  usePullToRefresh,
  useSyncState,
} from "../sync/refresh.ts";
import { HouseholdWishlists } from "../wishlist/household-wishlists.tsx";
import { householdWishlistsKey } from "../wishlist/queries.ts";
import { Stars } from "./stars.tsx";

const pageSize = 10;
const views = ["activity", "wishlists"] as const;

const singleKeys = {
  started: {
    other: "household.activity.started",
    own: "household.activity.ownStarted",
  },
  finished: {
    other: "household.activity.finished",
    own: "household.activity.ownFinished",
  },
  abandoned: {
    other: "household.activity.abandoned",
    own: "household.activity.ownAbandoned",
  },
  added: {
    other: "household.activity.added",
    own: "household.activity.ownAdded",
  },
} as const;

function eventDate(event: HouseholdActivityEvent) {
  return event.at !== null ? new Date(event.at) : fromIsoDate(event.day);
}

export function HouseholdScreen() {
  const { t } = useTranslation("common");
  const state = useLoadState();
  return (
    <TwoPane tab="household">
      {state === "loaded" ? (
        <HouseholdFeed />
      ) : (
        <NotLoaded state={state} title={t("nav.household")} />
      )}
    </TwoPane>
  );
}

function HouseholdFeed() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["common", "wishlist"]);
  const { refreshing, onRefresh } = usePullToRefresh();
  const queryClient = useQueryClient();
  const { wishlistSharing } = useSyncState();
  const params = useLocalSearchParams<{ view?: string }>();
  const view =
    wishlistSharing && params.view === "wishlists" ? "wishlists" : "activity";
  const miniInset = useMiniPlayerInset();

  return (
    <>
      <Stack.Screen options={{ title: t("common:nav.household") }} />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[styles.content, { marginBottom: miniInset }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              void queryClient.invalidateQueries({
                queryKey: householdWishlistsKey,
              });
              void onRefresh();
            }}
          />
        }
      >
        {wishlistSharing && (
          <SegmentedControl
            label={t("wishlist:household.switchLabel")}
            value={view}
            options={views.map((value) => ({
              value,
              label: t(`wishlist:household.${value}`),
            }))}
            onChange={(value) => router.setParams({ view: value })}
          />
        )}
        {view === "wishlists" ? <HouseholdWishlists /> : <Activity />}
      </ScrollView>
    </>
  );
}

function Activity() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("reading");
  const format = useFormat();
  const userId = useSession().user?.id ?? "";
  const { items: readingNow } = useLocalData((db) =>
    listHouseholdCurrent(db, userId),
  );
  const { items: allEvents } = useLocalData((db) =>
    listHouseholdActivity(db, userId, localTimeZone()),
  );
  const [visibleCount, setVisibleCount] = useState(pageSize);

  const visibleEvents = allEvents.slice(0, visibleCount);
  const hasMore = visibleCount < allEvents.length;
  const thisYear = new Date().getFullYear();

  return (
    <>
      <Text style={styles.subtitle}>{t("household.subtitle")}</Text>

      {readingNow.length > 0 && (
        <Section title={t("household.readingNow")}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.nowRow}
          >
            {readingNow.map((item) => (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                onPress={() => openBook("/more/household", item.book.id)}
                style={({ pressed }) => [
                  styles.nowCard,
                  pressed && styles.pressed,
                ]}
              >
                <BookCover
                  id={item.book.id}
                  title={item.book.title}
                  authors={item.book.authors}
                  thumbnailUrl={item.book.thumbnailUrl}
                  size="spine"
                  width={28}
                />
                <View style={styles.nowText}>
                  <Text numberOfLines={1} style={styles.nowTitle}>
                    {item.book.title}
                  </Text>
                  <Text numberOfLines={1} style={styles.nowUser}>
                    {item.user.name}
                  </Text>
                </View>
              </Pressable>
            ))}
          </ScrollView>
        </Section>
      )}

      <Section title={t("household.recentActivity")}>
        {allEvents.length === 0 ? (
          <Text style={styles.empty}>{t("household.empty")}</Text>
        ) : (
          <View style={styles.feed}>
            {visibleEvents.map((event) => {
              const date = eventDate(event);
              const formattedDate =
                date.getFullYear() === thisYear
                  ? format.dayMonth(date)
                  : format.date(date);
              return (
                <FeedCard
                  key={`${event.kind}:${event.id}`}
                  event={event}
                  formattedDate={formattedDate}
                />
              );
            })}
            {hasMore && (
              <Pressable
                accessibilityRole="button"
                onPress={() => setVisibleCount((n) => n + pageSize)}
                style={({ pressed }) => [
                  styles.showMore,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.showMoreText}>
                  {t("household.showMore")}
                </Text>
              </Pressable>
            )}
          </View>
        )}
      </Section>
    </>
  );
}

function ActivityHeadline({ event }: { event: HouseholdActivityEvent }) {
  const styles = useThemed(themedStyles);

  if (
    event.kind === "added" &&
    event.bookCount > 1 &&
    event.books.length >= 2
  ) {
    const [first, second] = event.books;
    if (!first || !second) return null;
    const extra = event.bookCount - 2;
    const i18nKey =
      extra === 0
        ? event.own
          ? "household.activity.ownAddedTwo"
          : "household.activity.addedTwo"
        : event.own
          ? "household.activity.ownAddedMany"
          : "household.activity.addedMany";
    return (
      <Text numberOfLines={3} ellipsizeMode="tail" style={styles.headline}>
        <Trans
          ns="reading"
          i18nKey={i18nKey}
          count={extra}
          values={{
            name: event.user.name,
            first: first.title,
            second: second.title,
            count: extra,
          }}
          components={{
            1: <Text style={styles.bold} />,
            2: <Text style={styles.bold} />,
          }}
        />
      </Text>
    );
  }

  const i18nKey = singleKeys[event.kind][event.own ? "own" : "other"];
  return (
    <Text numberOfLines={3} ellipsizeMode="tail" style={styles.headline}>
      <Trans
        ns="reading"
        i18nKey={i18nKey}
        values={{
          name: event.user.name,
          title: event.book.title,
        }}
        components={{
          1: <Text style={styles.bold} />,
        }}
      />
    </Text>
  );
}

function FeedCard({
  event,
  formattedDate,
}: {
  event: HouseholdActivityEvent;
  formattedDate: string;
}) {
  const styles = useThemed(themedStyles);
  const isBatch = event.kind === "added" && event.bookCount > 1;
  const remainingCovers = event.bookCount - event.books.length;

  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <View style={styles.headerLeft}>
          <View
            accessible={false}
            style={[
              styles.avatar,
              event.own ? styles.avatarOwn : styles.avatarOther,
            ]}
          >
            <Text
              style={[
                styles.avatarText,
                event.own ? styles.avatarTextOwn : styles.avatarTextOther,
              ]}
            >
              {event.user.name.charAt(0).toUpperCase()}
            </Text>
          </View>
          <View style={styles.headlineWrap}>
            <ActivityHeadline event={event} />
          </View>
        </View>
        <Text style={styles.date}>{formattedDate}</Text>
      </View>

      {isBatch ? (
        <View style={styles.batchRow}>
          {event.books.map((book) => (
            <Pressable
              key={book.id}
              accessibilityRole="button"
              accessibilityLabel={book.title}
              onPress={() => openBook("/more/household", book.id)}
              style={({ pressed }) => pressed && styles.pressed}
            >
              <BookCover
                id={book.id}
                title={book.title}
                authors={book.authors}
                thumbnailUrl={book.thumbnailUrl}
                size="small"
                width={48}
              />
            </Pressable>
          ))}
          {remainingCovers > 0 && (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.navigate("/")}
              style={({ pressed }) => [
                styles.moreTile,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.moreTileText}>+{remainingCovers}</Text>
            </Pressable>
          )}
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          onPress={() => openBook("/more/household", event.book.id)}
          style={({ pressed }) => [styles.bookRow, pressed && styles.pressed]}
        >
          <BookCover
            id={event.book.id}
            title={event.book.title}
            authors={event.book.authors}
            thumbnailUrl={event.book.thumbnailUrl}
            size="small"
            width={56}
          />
          <View style={styles.bookInfo}>
            <Text numberOfLines={2} style={styles.bookTitle}>
              {event.book.title}
            </Text>
            {event.book.authors.length > 0 && (
              <Text numberOfLines={1} style={styles.bookAuthors}>
                {event.book.authors.join(", ")}
              </Text>
            )}
            {event.rating !== null && (
              <View style={styles.starsWrap}>
                <Stars rating={event.rating} size={15} />
              </View>
            )}
            {event.note && (
              <View style={styles.noteBox}>
                <Text numberOfLines={4} style={styles.noteText}>
                  {event.note}
                </Text>
              </View>
            )}
          </View>
        </Pressable>
      )}
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: {
      paddingHorizontal: 16,
      paddingTop: 8,
      paddingBottom: 32,
      gap: 20,
    },
    subtitle: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.inkMuted,
    },
    nowRow: {
      gap: 10,
      paddingVertical: 2,
    },
    nowCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      width: 210,
      padding: 10,
      borderRadius: 12,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    nowText: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    nowTitle: {
      fontSize: 14,
      lineHeight: 18,
      fontWeight: "600",
      color: colors.ink,
    },
    nowUser: {
      fontSize: 12,
      lineHeight: 16,
      color: colors.inkMuted,
    },
    feed: {
      gap: 12,
    },
    card: {
      gap: 12,
      padding: 14,
      borderRadius: 14,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    cardHeader: {
      flexDirection: "row",
      alignItems: "flex-start",
      justifyContent: "space-between",
      gap: 10,
    },
    headerLeft: {
      flex: 1,
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 10,
      minWidth: 0,
    },
    avatar: {
      width: 28,
      height: 28,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
    },
    avatarOwn: {
      backgroundColor: colors.ink,
    },
    avatarOther: {
      backgroundColor: colors.accentTint,
    },
    avatarText: {
      fontSize: 12,
      fontWeight: "600",
    },
    avatarTextOwn: {
      color: colors.onInk,
    },
    avatarTextOther: {
      color: colors.accentHover,
    },
    headlineWrap: {
      flex: 1,
      minWidth: 0,
    },
    headline: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.ink,
    },
    bold: {
      fontWeight: "600",
    },
    date: {
      fontSize: 12,
      lineHeight: 16,
      color: colors.inkMuted,
      paddingTop: 2,
    },
    batchRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      gap: 10,
      paddingLeft: 38,
    },
    moreTile: {
      width: 48,
      height: 72,
      borderRadius: 4,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      backgroundColor: colors.chip,
      alignItems: "center",
      justifyContent: "center",
    },
    moreTileText: {
      fontSize: 12,
      fontWeight: "600",
      color: colors.inkMuted,
    },
    bookRow: {
      flexDirection: "row",
      gap: 12,
      paddingLeft: 38,
    },
    bookInfo: {
      flex: 1,
      minWidth: 0,
      gap: 3,
    },
    bookTitle: {
      fontFamily: fonts.title,
      fontSize: 16,
      lineHeight: 21,
      fontWeight: "600",
      color: colors.ink,
    },
    bookAuthors: {
      fontSize: 13,
      lineHeight: 18,
      color: colors.inkMuted,
    },
    starsWrap: {
      paddingTop: 2,
    },
    noteBox: {
      marginTop: 4,
      paddingLeft: 10,
      borderLeftWidth: 2,
      borderLeftColor: colors.border,
    },
    noteText: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.ink,
    },
    showMore: {
      alignSelf: "center",
      paddingHorizontal: 18,
      paddingVertical: 10,
      borderRadius: 10,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      marginTop: 4,
    },
    showMoreText: {
      fontSize: 14,
      fontWeight: "600",
      color: colors.accent,
    },
    empty: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.inkMuted,
    },
    pressed: {
      opacity: 0.7,
    },
  }),
);

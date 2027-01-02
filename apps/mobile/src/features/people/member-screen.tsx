import { fromIsoDate } from "@hootshelf/core";
import { useQueryClient } from "@tanstack/react-query";
import { router, Stack, useLocalSearchParams } from "expo-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { memberReading } from "../../data/people.ts";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useToday } from "../../use-today.ts";
import { BookCover } from "../books/book-cover.tsx";
import { Section } from "../books/section.tsx";
import { usePageEnd } from "../player/mini-player.tsx";
import { Stars } from "../reading/stars.tsx";
import { useSession } from "../session/session.ts";
import { RowButton } from "../shell/form-controls.tsx";
import { readableColumn } from "../shell/layout.ts";
import { openFromPage } from "../shell/open-from-page.ts";
import { usePullToRefresh, useSyncState } from "../sync/refresh.ts";
import { HouseholdWishlists } from "../wishlist/household-wishlists.tsx";
import { householdWishlistsKey } from "../wishlist/queries.ts";

const latest = 5;

/** What somebody in the household reads, has read and wishes for. */
export function MemberScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["phone-people", "reading", "people"]);
  const format = useFormat();
  const year = Number(useToday().slice(0, 4));
  const userId = useSession().user?.id ?? "";
  const member = useLocalData((db) => memberReading(db, userId, id));
  const { wishlistSharing } = useSyncState();
  const queryClient = useQueryClient();
  const { refreshing, onRefresh } = usePullToRefresh();
  const { inset, scroll } = usePageEnd();
  if (!member) {
    return <Text style={styles.gone}>{t("member.gone")}</Text>;
  }
  const { name } = member.user;

  return (
    <>
      <Stack.Screen options={{ title: name }} />
      <ScrollView
        {...scroll}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[styles.content, { paddingBottom: 32 + inset }]}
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
        <Section title={t("reading:household.readingNow")}>
          {member.reading.length === 0 ? (
            <Text style={styles.note}>{t("people:home.readsNothing")}</Text>
          ) : (
            member.reading.map((book) => <BookRow key={book.id} book={book} />)
          )}
        </Section>
        {member.finished.length > 0 && (
          <Section title={t("member.finished")}>
            {member.finished.slice(0, latest).map((event) => (
              <BookRow key={event.id} book={event.book}>
                <Text style={styles.note}>
                  {format.date(
                    event.at !== null
                      ? new Date(event.at)
                      : fromIsoDate(event.day),
                  )}
                </Text>
                {event.rating !== null && (
                  <Stars rating={event.rating} size={15} />
                )}
              </BookRow>
            ))}
          </Section>
        )}
        <RowButton
          label={t("member.year", { name, year })}
          onPress={() =>
            router.navigate({ pathname: "/journal", params: { who: id } })
          }
        />
        {wishlistSharing && <HouseholdWishlists memberId={id} />}
      </ScrollView>
    </>
  );
}

function BookRow({
  book,
  children,
}: {
  book: {
    id: string;
    title: string;
    authors: string[];
    thumbnailUrl: string | null;
  };
  children?: ReactNode;
}) {
  const styles = useThemed(themedStyles);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => openFromPage("people", book.id)}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <BookCover
        id={book.id}
        title={book.title}
        authors={book.authors}
        thumbnailUrl={book.thumbnailUrl}
        size="small"
        width={48}
      />
      <View style={styles.text}>
        <Text style={styles.title} numberOfLines={2}>
          {book.title}
        </Text>
        <Text style={styles.note} numberOfLines={1}>
          {book.authors.join(", ")}
        </Text>
        {children}
      </View>
    </Pressable>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: { ...readableColumn, padding: 16, gap: 28 },
    gone: {
      padding: 32,
      fontSize: 15,
      lineHeight: 20,
      textAlign: "center",
      color: colors.inkMuted,
    },
    row: { flexDirection: "row", gap: 12, paddingVertical: 4 },
    pressed: { opacity: 0.7 },
    text: { flex: 1, gap: 2, alignItems: "flex-start" },
    title: {
      fontSize: 15,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
    },
    note: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  }),
);

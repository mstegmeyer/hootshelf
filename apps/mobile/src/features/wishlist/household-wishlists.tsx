import { useMutation, useQueryClient } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import {
  Alert,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { listHouseholdWishlists } from "../../data/reading.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { BookCover } from "../books/book-cover.tsx";
import {
  callServer,
  errorCode,
  Unreachable,
  useErrorMessage,
} from "../server/call.ts";
import { useSession } from "../session/session.ts";
import { AlertText, announce } from "../shell/announce.tsx";
import { openBook, rootPath } from "../shell/chosen-book.ts";
import {
  RowButton,
  SecondaryButton,
  useTakesLong,
} from "../shell/form-controls.tsx";
import { Ring } from "../shell/ring.tsx";
import { showSnackbar } from "../shell/snackbar.tsx";
import { PlatformSymbol } from "../shell/symbol.tsx";
import { titleFont } from "../shell/title-font.ts";
import { useServerReachable } from "../sync/refresh.ts";
import {
  householdWishlistsKey,
  useHouseholdWishlistsAnswer,
} from "./queries.ts";

type Book = ReturnType<
  typeof listHouseholdWishlists
>["items"][number]["wishes"][number]["book"];

/**
 * The other members' wishlists from the phone's copy, with what is taken from
 * the server while it can be reached.
 */
export function HouseholdWishlists() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["wishlist", "common"]);
  const { t: tReading } = useTranslation("reading");
  const userId = useSession().user?.id ?? "";
  const lists = useLocalData((db) => listHouseholdWishlists(db, userId)).items;
  const reachable = useServerReachable();
  const answer = useHouseholdWishlistsAnswer();
  const { refetch } = answer;
  useFocusEffect(
    useCallback(() => {
      if (reachable) void refetch();
    }, [reachable, refetch]),
  );
  const states = new Map(
    reachable
      ? answer.data?.items.flatMap((list) =>
          list.wishes.map((wish) => [wish.id, wish] as const),
        )
      : [],
  );
  const offersToBuy = lists.some(({ wishes }) =>
    wishes.some(({ id }) => {
      const state = states.get(id);
      return state?.isbn && state.mark !== "taken";
    }),
  );

  return (
    <>
      {!reachable ? (
        <Text style={styles.banner}>{t("household.offline")}</Text>
      ) : (
        <View style={styles.intro}>
          <Text style={styles.hint}>{t("household.hint")}</Text>
          {offersToBuy && (
            <Text style={styles.note}>{tReading("buy.note")}</Text>
          )}
        </View>
      )}
      {reachable && answer.isError && !answer.data && (
        <View style={styles.failed}>
          <AlertText style={styles.hint}>{t("household.notLoaded")}</AlertText>
          <SecondaryButton
            label={t("common:errors.retry")}
            onPress={() => void answer.refetch()}
          />
        </View>
      )}
      {lists.length === 0 && (
        <Text style={styles.hint}>{t("household.empty")}</Text>
      )}
      {lists.map(({ user, wishes }) => (
        <View key={user.id} style={styles.member}>
          <View style={styles.name}>
            <View accessible={false} style={styles.avatar}>
              <Text style={styles.initial}>
                {user.name.charAt(0).toUpperCase()}
              </Text>
            </View>
            <Text style={styles.memberName} accessibilityRole="header">
              {user.name}
            </Text>
          </View>
          {wishes.map((wish) => (
            <WishCard
              key={wish.id}
              id={wish.id}
              book={wish.book}
              mark={states.get(wish.id)?.mark}
              isbn={states.get(wish.id)?.isbn ?? null}
            />
          ))}
        </View>
      ))}
    </>
  );
}

function useMarkChange(id: string) {
  const { t } = useTranslation("wishlist");
  const queryClient = useQueryClient();
  const errorMessage = useErrorMessage();
  return useMutation({
    mutationFn: (action: "take" | "free" | "undo") =>
      callServer((api) => {
        const { mark } = api.reading.wishes[":id"];
        return action === "take"
          ? mark.$put({ param: { id }, json: { markId: randomUUID() } })
          : mark.$delete({
              param: { id },
              query: action === "undo" ? { undo: "true" } : {},
            });
      }),
    networkMode: "always",
    onSuccess: (_, action) => {
      if (action === "take") announce(t("mark.marked"));
    },
    onError: (error) =>
      showSnackbar({
        tone: "error",
        message:
          error instanceof Unreachable
            ? t("mark.notSaved")
            : errorCode(error) === "already_taken"
              ? t("mark.raced")
              : errorMessage(error),
      }),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: householdWishlistsKey }),
  });
}

function WishCard({
  id,
  book,
  mark,
  isbn,
}: {
  id: string;
  book: Book;
  /** Undefined while the server has not said. */
  mark: "taken" | "mine" | null | undefined;
  isbn: string | null;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("wishlist");
  const { t: tReading } = useTranslation("reading");
  const change = useMarkChange(id);
  const showsRing = useTakesLong(change.isPending);
  const open = () => openBook(rootPath.household, book.id);
  const askToFree = () =>
    Alert.alert(
      t("freeConfirm.title"),
      t("freeConfirm.text", { title: book.title }),
      [
        { text: t("freeConfirm.keep"), style: "cancel" },
        {
          text: t("mark.free"),
          style: "destructive",
          onPress: () => change.mutate("free"),
        },
      ],
    );
  const textButton = (label: string, spoken: string, onPress: () => void) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityState={{
        disabled: change.isPending,
        busy: change.isPending,
      }}
      onPress={change.isPending ? undefined : onPress}
      style={({ pressed }) => [
        styles.textButton,
        pressed && !change.isPending && styles.pressed,
      ]}
    >
      <Text style={[styles.textButtonLabel, showsRing && styles.unseen]}>
        {label}
      </Text>
      {showsRing && (
        <View style={styles.ring}>
          <Ring phase="working" color={colors.accent} />
        </View>
      )}
    </Pressable>
  );

  return (
    <View style={styles.card}>
      <Pressable accessible={false} onPress={open}>
        <BookCover
          id={book.id}
          title={book.title}
          authors={book.authors}
          thumbnailUrl={book.thumbnailUrl}
          size="small"
          width={64}
        />
      </Pressable>
      <View style={styles.text}>
        <Text style={styles.title} accessibilityRole="link" onPress={open}>
          {book.title}
        </Text>
        <Text style={styles.authors}>{book.authors.join(", ")}</Text>
        {mark === null && (
          <View style={styles.take}>
            <RowButton
              primary
              label={t("mark.take")}
              accessibilityLabel={t("mark.takeNamed", { title: book.title })}
              busy={change.isPending}
              onPress={() => change.mutate("take")}
            />
          </View>
        )}
        {mark === "taken" && (
          <View style={styles.state}>
            <Text style={[styles.chip, styles.taken]}>{t("mark.taken")}</Text>
            {textButton(
              t("mark.free"),
              t("mark.freeNamed", { title: book.title }),
              askToFree,
            )}
          </View>
        )}
        {mark === "mine" && (
          <View style={styles.state}>
            <View
              accessible
              accessibilityLabel={t("mark.mine")}
              style={[styles.mine, styles.chipBox]}
            >
              <PlatformSymbol
                name="checkmark"
                size={12}
                color={colors.accentHover}
                contain
              />
              <Text style={styles.mineText}>{t("mark.mine")}</Text>
            </View>
            {textButton(
              t("mark.undo"),
              t("mark.undoNamed", { title: book.title }),
              () => change.mutate("undo"),
            )}
          </View>
        )}
        {isbn && mark !== "taken" && mark !== undefined && (
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={t("mark.buyNamed", { title: book.title })}
            onPress={() => Linking.openURL(tReading("buy.url", { isbn }))}
            style={({ pressed }) => [
              styles.textButton,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.textButtonLabel}>{tReading("buy.link")}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

// With large text a chip is wider than its card unless it may shrink and wrap.
const chip = {
  flexShrink: 1,
  maxWidth: "100%",
  paddingHorizontal: 12,
  paddingVertical: 3,
  borderRadius: 12,
  overflow: "hidden",
} as const;

const themedStyles = themed((colors) =>
  StyleSheet.create({
    hint: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    banner: {
      padding: 12,
      borderRadius: 10,
      overflow: "hidden",
      fontSize: 14,
      lineHeight: 20,
      color: colors.ink,
      backgroundColor: colors.accentTint,
    },
    failed: { gap: 8 },
    intro: { gap: 8 },
    note: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
    member: { gap: 10 },
    name: { flexDirection: "row", alignItems: "center", gap: 10 },
    avatar: {
      width: 28,
      height: 28,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.accentTint,
    },
    initial: { fontSize: 12, fontWeight: "600", color: colors.accentHover },
    memberName: {
      flexShrink: 1,
      ...titleFont,
      fontSize: 18,
      lineHeight: 24,
      color: colors.ink,
    },
    card: {
      flexDirection: "row",
      gap: 14,
      padding: 14,
      borderRadius: 14,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    text: { flex: 1, minWidth: 0, gap: 2, alignItems: "flex-start" },
    title: {
      ...titleFont,
      fontSize: 17,
      lineHeight: 22,
      color: colors.ink,
    },
    authors: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    take: { marginTop: 6 },
    state: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      columnGap: 16,
    },
    chip: { ...chip, fontSize: 13, lineHeight: 18, fontWeight: "600" },
    taken: { color: colors.lent, backgroundColor: colors.lentTint },
    chipBox: { ...chip, flexDirection: "row", alignItems: "center", gap: 6 },
    mine: { backgroundColor: colors.accentTint },
    mineText: {
      flexShrink: 1,
      fontSize: 13,
      lineHeight: 18,
      fontWeight: "600",
      color: colors.accentHover,
    },
    textButton: { minHeight: 44, justifyContent: "center" },
    textButtonLabel: { fontSize: 14, fontWeight: "600", color: colors.accent },
    unseen: { opacity: 0 },
    ring: {
      ...StyleSheet.absoluteFill,
      alignItems: "center",
      justifyContent: "center",
    },
    pressed: { opacity: 0.6 },
  }),
);

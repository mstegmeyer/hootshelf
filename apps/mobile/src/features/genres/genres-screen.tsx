import { router, Stack } from "expo-router";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  type HostInstance,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { type GenreItem, listGenres } from "../../data/genres.ts";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { DeletableRows, NoneBox } from "../books/section.tsx";
import { callServer } from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { showActionMenu } from "../shell/action-menu";
import { HeldRow } from "../shell/held-row.tsx";
import { readableColumn } from "../shell/layout.ts";
import { MoreButton } from "../shell/more-button.tsx";
import { PageScroll } from "../shell/page-scroll.tsx";
import { Toolbar } from "../shell/toolbar";
import { useHeld } from "../sync/held.ts";
import {
  refreshCopy,
  usePullToRefresh,
  useServerReachable,
} from "../sync/refresh.ts";
import { useGenreName } from "./genre-name.ts";

/** Every genre with its books, alphabetical in the interface language. */
export function GenresScreen() {
  const styles = useThemed(themedStyles);
  const { t, i18n } = useTranslation("genres");
  const genreName = useGenreName();
  const reachable = useServerReachable();
  const { refreshing, onRefresh } = usePullToRefresh();
  const openMenu = useGenreMenu();
  const collator = new Intl.Collator(i18n.resolvedLanguage);
  const genres = useLocalData(listGenres)
    .map((genre) => ({ ...genre, label: genreName(genre) }))
    .sort((a, b) => collator.compare(a.label, b.label));

  return (
    <>
      <Stack.Screen options={{ title: t("title") }} />
      <Toolbar placement="right">
        <Toolbar.Button
          icon="plus"
          accessibilityLabel={t("add")}
          disabled={!reachable}
          onPress={() => router.push("/genre")}
        />
      </Toolbar>
      <PageScroll
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {genres.length === 0 ? (
          <NoneBox text={t("empty")} />
        ) : (
          <DeletableRows>
            {genres.map((genre) => (
              <GenreRow
                key={genre.id}
                genre={genre}
                onMenu={() => openMenu(genre, genre.label)}
              />
            ))}
          </DeletableRows>
        )}
        {!reachable && <NeedsServerHint />}
      </PageScroll>
    </>
  );
}

function GenreRow({
  genre,
  onMenu,
}: {
  genre: GenreItem & { label: string };
  onMenu: () => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("genres");
  const format = useFormat();
  const name = useRef<HostInstance>(null);
  return (
    <HeldRow
      held={`genre:${genre.id}`}
      label={t("deleted", { name: genre.label })}
      nameRef={name}
      slimStyle={[styles.row, styles.slim]}
    >
      <View style={styles.row}>
        <Text ref={name} style={styles.name} numberOfLines={1}>
          {genre.label}
        </Text>
        <Text style={styles.count}>{format.number(genre.bookCount)}</Text>
        <MoreButton label={t("menu", { name: genre.label })} onPress={onMenu} />
      </View>
    </HeldRow>
  );
}

/** The menu of a genre: rename or delete it, both through the server. */
function useGenreMenu() {
  const { t } = useTranslation(["genres", "sync", "common"]);
  const reachable = useServerReachable();
  const { hold } = useHeld();

  const remove = (genre: GenreItem, label: string) =>
    hold({
      keys: [`genre:${genre.id}`],
      name: label,
      send: () =>
        callServer((api) =>
          api.genres[":id"].$delete({ param: { id: genre.id } }),
        ),
      refresh: refreshCopy,
    });

  return (genre: GenreItem, label: string) =>
    showActionMenu({
      title: label,
      message: reachable ? undefined : t("sync:needsServer"),
      cancel: t("common:form.cancel"),
      actions: [
        {
          label: t("rename"),
          disabled: !reachable,
          onPress: () =>
            router.push({ pathname: "/genre", params: { id: genre.id } }),
        },
        {
          label: t("delete"),
          destructive: true,
          disabled: !reachable,
          onPress: () => remove(genre, label),
        },
      ],
    });
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: { ...readableColumn, padding: 16, gap: 16 },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingLeft: 14,
      paddingVertical: 2,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    slim: { paddingRight: 14 },
    name: { flex: 1, fontSize: 15, lineHeight: 20, color: colors.ink },
    count: {
      fontSize: 13,
      color: colors.inkMuted,
      fontVariant: ["tabular-nums"],
    },
  }),
);

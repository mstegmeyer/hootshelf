import { router, Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { type GenreItem, listGenres } from "../../data/genres.ts";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { NoneBox, Rows } from "../books/section.tsx";
import { callServer, useErrorMessage } from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { showActionMenu } from "../shell/action-menu";
import { readableColumn } from "../shell/layout.ts";
import { MoreButton } from "../shell/more-button.tsx";
import { Toolbar } from "../shell/toolbar";
import {
  refresh,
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
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        <Text style={styles.subtitle}>{t("subtitle")}</Text>
        {genres.length === 0 ? (
          <NoneBox text={t("empty")} />
        ) : (
          <Rows>
            {genres.map((genre, index) => (
              <GenreRow
                key={genre.id}
                genre={genre}
                first={index === 0}
                onMenu={() => openMenu(genre, genre.label)}
              />
            ))}
          </Rows>
        )}
        {!reachable && <NeedsServerHint />}
      </ScrollView>
    </>
  );
}

function GenreRow({
  genre,
  first,
  onMenu,
}: {
  genre: GenreItem & { label: string };
  first: boolean;
  onMenu: () => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("genres");
  const format = useFormat();
  return (
    <View style={[styles.row, !first && styles.line]}>
      <Text style={styles.name} numberOfLines={1}>
        {genre.label}
      </Text>
      <Text style={styles.count}>{format.number(genre.bookCount)}</Text>
      <MoreButton label={t("menu", { name: genre.label })} onPress={onMenu} />
    </View>
  );
}

/** The menu of a genre: rename or delete it, both through the server. */
function useGenreMenu() {
  const { t } = useTranslation(["genres", "sync", "common"]);
  const reachable = useServerReachable();
  const errorMessage = useErrorMessage();

  const remove = async (genre: GenreItem, label: string) => {
    try {
      await callServer((api) =>
        api.genres[":id"].$delete({ param: { id: genre.id } }),
      );
    } catch (error) {
      Alert.alert(
        t("deleteTitle", { name: label }),
        errorMessage(error as Error),
      );
      return;
    }
    await refresh();
  };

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
          onPress: () =>
            Alert.alert(
              t("deleteTitle", { name: label }),
              t("deleteText", { count: genre.bookCount }),
              [
                { text: t("common:form.cancel"), style: "cancel" },
                {
                  text: t("deleteSubmit"),
                  style: "destructive",
                  onPress: () => remove(genre, label),
                },
              ],
            ),
        },
      ],
    });
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: { ...readableColumn, padding: 16, paddingBottom: 32, gap: 16 },
    subtitle: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingLeft: 14,
      paddingVertical: 2,
    },
    line: { borderTopWidth: 1, borderTopColor: colors.border },
    name: { flex: 1, fontSize: 15, lineHeight: 20, color: colors.ink },
    count: {
      fontSize: 13,
      color: colors.inkMuted,
      fontVariant: ["tabular-nums"],
    },
  }),
);

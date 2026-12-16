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
import { type LocationNode, listLocations } from "../../data/locations.ts";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { NoneBox, Rows } from "../books/section.tsx";
import { callServer, errorCode } from "../server/call.ts";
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
import { useLocationError } from "./location-error.ts";
import { directChildCount } from "./targets.ts";

/** The places, rooms and shelves as a tree with the books in each. */
export function LocationsScreen() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("locations");
  const locations = useLocalData(listLocations);
  const reachable = useServerReachable();
  const { refreshing, onRefresh } = usePullToRefresh();
  const openMenu = useLocationMenu(locations);

  return (
    <>
      <Stack.Screen options={{ title: t("title") }} />
      <Toolbar placement="right">
        <Toolbar.Button
          icon="plus"
          accessibilityLabel={t("add")}
          disabled={!reachable}
          onPress={() => router.push("/location")}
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
        {locations.length === 0 ? (
          <NoneBox text={t("empty")} />
        ) : (
          <Rows>
            {locations.map((node, index) => (
              <LocationRow
                key={node.id}
                node={node}
                first={index === 0}
                onMenu={() => openMenu(node)}
              />
            ))}
          </Rows>
        )}
        {!reachable && <NeedsServerHint />}
      </ScrollView>
    </>
  );
}

function LocationRow({
  node,
  first,
  onMenu,
}: {
  node: LocationNode;
  first: boolean;
  onMenu: () => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("locations");
  const format = useFormat();
  const depth = node.path.length - 1;
  return (
    <View style={[styles.row, !first && styles.line]}>
      <Text
        style={[
          styles.name,
          depth === 0 && styles.top,
          { paddingLeft: 14 + depth * 20 },
        ]}
        numberOfLines={1}
      >
        {node.name}
      </Text>
      <Text style={styles.count}>{format.number(node.bookCount)}</Text>
      <MoreButton label={t("menu", { name: node.name })} onPress={onMenu} />
    </View>
  );
}

/**
 * The menu of a place: rename or move it, add a place inside it, move all its
 * books (when it holds any) and delete it. Empty places ask for confirmation
 * directly; places with books or nested locations open a sheet to pick where
 * their contents go. All actions need the server, so they are disabled, with
 * the reason, while it is out of reach.
 */
function useLocationMenu(locations: LocationNode[]) {
  const { t } = useTranslation(["locations", "sync", "common"]);
  const reachable = useServerReachable();
  const locationError = useLocationError();

  const removeEmpty = async (node: LocationNode) => {
    try {
      await callServer((api) =>
        api.locations[":id"].$delete({ param: { id: node.id }, query: {} }),
      );
    } catch (error) {
      if (errorCode(error as Error) === "location_not_empty") {
        // The phone's copy was out of date: refresh and let the user pick where
        // the newly-found contents should move.
        await refresh();
        router.push({ pathname: "/delete-location", params: { id: node.id } });
        return;
      }
      Alert.alert(t("delete"), locationError(error as Error));
      return;
    }
    await refresh();
  };

  return (node: LocationNode) => {
    const holds =
      node.bookCount > 0 || directChildCount(locations, node.id) > 0;
    showActionMenu({
      title: node.name,
      message: reachable ? undefined : t("sync:needsServer"),
      cancel: t("common:form.cancel"),
      actions: [
        {
          label: t("edit"),
          disabled: !reachable,
          onPress: () =>
            router.push({ pathname: "/location", params: { id: node.id } }),
        },
        {
          label: t("addInside"),
          disabled: !reachable,
          onPress: () =>
            router.push({
              pathname: "/location",
              params: { parentId: node.id },
            }),
        },
        ...(node.bookCount > 0
          ? [
              {
                label: t("moveBooks"),
                disabled: !reachable,
                onPress: () =>
                  router.push({
                    pathname: "/move-location-books",
                    params: { id: node.id },
                  }),
              },
            ]
          : []),
        {
          label: t("delete"),
          destructive: true,
          disabled: !reachable,
          onPress: () =>
            holds
              ? router.push({
                  pathname: "/delete-location",
                  params: { id: node.id },
                })
              : Alert.alert(
                  t("deleteTitle", { name: node.name }),
                  t("deleteText"),
                  [
                    { text: t("common:form.cancel"), style: "cancel" },
                    {
                      text: t("deleteSubmit"),
                      style: "destructive",
                      onPress: () => removeEmpty(node),
                    },
                  ],
                ),
        },
      ],
    });
  };
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: { ...readableColumn, padding: 16, paddingBottom: 32, gap: 16 },
    subtitle: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingVertical: 2,
    },
    line: { borderTopWidth: 1, borderTopColor: colors.border },
    name: {
      flex: 1,
      fontSize: 15,
      lineHeight: 20,
      color: colors.ink,
    },
    top: { fontWeight: "600" },
    count: {
      fontSize: 13,
      color: colors.inkMuted,
      fontVariant: ["tabular-nums"],
    },
  }),
);

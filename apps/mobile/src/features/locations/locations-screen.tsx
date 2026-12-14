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
import { localDb } from "../../local-db.ts";
import { colors } from "../../theme.ts";
import { useLocalData } from "../../use-local-data.ts";
import { NoneBox, Rows } from "../books/section.tsx";
import { callServer, errorCode, useErrorMessage } from "../server/call.ts";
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

/** The places, rooms and shelves as a tree with the books in each. */
export function LocationsScreen() {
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
 * The menu of a place: rename or move it, add a place inside it, delete it.
 * All need the server, so they are disabled, with the reason, while it is out
 * of reach. A place that is not empty cannot be deleted, as on the web.
 */
function useLocationMenu(locations: LocationNode[]) {
  const { t } = useTranslation(["locations", "sync", "common"]);
  const reachable = useServerReachable();
  const errorMessage = useErrorMessage();

  const blockedReason = (nodes: LocationNode[], node: LocationNode) =>
    nodes.some((other) => other.parentId === node.id)
      ? t("blockedByChildren")
      : node.bookCount > 0
        ? t("blockedByBooks", { count: node.bookCount })
        : undefined;

  const remove = async (node: LocationNode) => {
    try {
      await callServer((api) =>
        api.locations[":id"].$delete({ param: { id: node.id }, query: {} }),
      );
    } catch (error) {
      let message = errorMessage(error as Error);
      if (errorCode(error as Error) === "location_not_empty") {
        // The phone's copy was out of date: bring it up to date for the reason.
        await refresh();
        const nodes = listLocations(localDb);
        const current = nodes.find((other) => other.id === node.id);
        message = (current && blockedReason(nodes, current)) ?? message;
      }
      Alert.alert(t("delete"), message);
      return;
    }
    await refresh();
  };

  return (node: LocationNode) => {
    const blocked = blockedReason(locations, node);
    showActionMenu({
      title: node.name,
      message: reachable ? blocked : t("sync:needsServer"),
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
        {
          label: t("delete"),
          destructive: true,
          disabled: !reachable || blocked !== undefined,
          onPress: () =>
            Alert.alert(
              t("deleteTitle", { name: node.name }),
              t("deleteText"),
              [
                { text: t("common:form.cancel"), style: "cancel" },
                {
                  text: t("deleteSubmit"),
                  style: "destructive",
                  onPress: () => remove(node),
                },
              ],
            ),
        },
      ],
    });
  };
}

const styles = StyleSheet.create({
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
});

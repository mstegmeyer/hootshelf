import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { router, Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { Rows } from "../books/section.tsx";
import {
  type Api,
  callServer,
  errorCode,
  useErrorMessage,
} from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { useSession } from "../session/session.ts";
import { showActionMenu } from "../shell/action-menu";
import { AlertText } from "../shell/announce.tsx";
import { SecondaryButton } from "../shell/form-controls.tsx";
import { readableColumn } from "../shell/layout.ts";
import { MoreButton } from "../shell/more-button.tsx";
import { Toolbar } from "../shell/toolbar";
import { useServerReachable } from "../sync/refresh.ts";

type ListedUser = {
  id: string;
  name: string;
  email: string;
  role: "admin" | "member";
};

const usersKey = ["users"];

/**
 * Everyone who can sign in, from the server: the phone's copy has no users.
 * Without a connection the screen says so instead of listing.
 */
export function UsersScreen() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("users");
  const format = useFormat();
  const reachable = useServerReachable();
  const errorMessage = useErrorMessage();
  const self = useSession().user?.id;
  const openMenu = useUserMenu();

  const users = useInfiniteQuery({
    queryKey: usersKey,
    queryFn: ({ pageParam }) =>
      callServer((api) => api.users.$get({ query: { cursor: pageParam } })),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: reachable,
    retry: false,
  });
  const items = users.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <>
      <Stack.Screen options={{ title: t("title") }} />
      <Toolbar placement="right">
        <Toolbar.Button
          icon="plus"
          accessibilityLabel={t("add")}
          disabled={!reachable}
          onPress={() => router.push("/user")}
        />
      </Toolbar>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={users.isRefetching && !users.isFetchingNextPage}
            onRefresh={() => void users.refetch()}
          />
        }
      >
        <Text style={styles.subtitle}>{t("subtitle")}</Text>
        {!reachable ? (
          <NeedsServerHint />
        ) : users.isPending ? (
          <ActivityIndicator />
        ) : users.error ? (
          <AlertText style={styles.error}>
            {errorMessage(users.error)}
          </AlertText>
        ) : (
          <Rows>
            {items.map((user, index) => (
              <View
                key={user.id}
                style={[styles.row, index > 0 && styles.line]}
              >
                <View style={styles.text}>
                  <View style={styles.nameLine}>
                    <Text style={styles.name} numberOfLines={1}>
                      {user.name}
                    </Text>
                    <Text style={styles.role}>{t(`roles.${user.role}`)}</Text>
                  </View>
                  <Text style={styles.note} numberOfLines={1}>
                    {user.email} ·{" "}
                    {t("added", { date: format.date(user.createdAt) })}
                  </Text>
                </View>
                {/* Your own password is changed on the Account screen. */}
                {user.id !== self && (
                  <MoreButton
                    label={t("menu", { name: user.name })}
                    onPress={() => openMenu(user)}
                  />
                )}
              </View>
            ))}
          </Rows>
        )}
        {users.hasNextPage && (
          <SecondaryButton
            label={t("loadMore")}
            disabled={users.isFetchingNextPage}
            onPress={() => users.fetchNextPage()}
          />
        )}
      </ScrollView>
    </>
  );
}

/** Reset a password, change the role, or remove: each through the server. */
function useUserMenu() {
  const { t } = useTranslation(["users", "sync", "common"]);
  const reachable = useServerReachable();
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();

  const change = async <
    Res extends { ok: boolean; status: number; json(): Promise<unknown> },
  >(
    title: string,
    request: (api: Api) => Promise<Res>,
  ) => {
    try {
      await callServer(request);
    } catch (error) {
      Alert.alert(
        title,
        errorCode(error as Error) === "last_admin"
          ? t("lastAdmin")
          : errorMessage(error as Error),
      );
      return;
    }
    await queryClient.invalidateQueries({ queryKey: usersKey });
  };

  const confirm = (
    title: string,
    text: string,
    submit: string,
    action: () => void,
    destructive = false,
  ) =>
    Alert.alert(title, text, [
      { text: t("common:form.cancel"), style: "cancel" },
      {
        text: submit,
        style: destructive ? "destructive" : "default",
        onPress: action,
      },
    ]);

  return (user: ListedUser) => {
    const role = user.role === "admin" ? "member" : "admin";
    const roleKey = role === "admin" ? "makeAdmin" : "removeAdmin";
    return showActionMenu({
      title: user.name,
      message: reachable ? undefined : t("sync:needsServer"),
      cancel: t("common:form.cancel"),
      actions: [
        {
          label: t("resetPassword"),
          disabled: !reachable,
          onPress: () =>
            router.push({
              pathname: "/reset-password",
              params: { id: user.id, name: user.name, email: user.email },
            }),
        },
        {
          label: t(roleKey),
          disabled: !reachable,
          onPress: () =>
            confirm(
              t(`${roleKey}Title`, { name: user.name }),
              t(`${roleKey}Text`, { name: user.name }),
              t(roleKey),
              () =>
                change(t(`${roleKey}Title`, { name: user.name }), (api) =>
                  api.users[":id"].role.$put({
                    param: { id: user.id },
                    json: { role },
                  }),
                ),
            ),
        },
        {
          label: t("remove"),
          destructive: true,
          disabled: !reachable,
          onPress: () =>
            confirm(
              t("removeTitle", { name: user.name }),
              t("removeText", { name: user.name }),
              t("removeSubmit"),
              () =>
                change(t("removeTitle", { name: user.name }), (api) =>
                  api.users[":id"].$delete({ param: { id: user.id } }),
                ),
              true,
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
    error: { fontSize: 14, lineHeight: 20, color: colors.danger },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingLeft: 14,
      paddingVertical: 8,
      minHeight: 60,
    },
    line: { borderTopWidth: 1, borderTopColor: colors.border },
    text: { flex: 1, gap: 2 },
    nameLine: { flexDirection: "row", alignItems: "center", gap: 8 },
    name: {
      flexShrink: 1,
      fontSize: 15,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
    },
    role: {
      overflow: "hidden",
      paddingHorizontal: 8,
      borderRadius: 9,
      backgroundColor: colors.accentTint,
      fontSize: 12,
      lineHeight: 18,
      fontWeight: "500",
      color: colors.accentHover,
    },
    note: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  }),
);

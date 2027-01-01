import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Alert, StyleSheet, Text, View } from "react-native";
import { listMembers } from "../../data/statistics.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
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
import { MoreButton } from "../shell/more-button.tsx";
import { showSnackbar } from "../shell/snackbar.tsx";
import { useServerReachable } from "../sync/refresh.ts";
import { type ListedUser, usersKey } from "../users/listed-user.ts";
import { Avatar } from "./avatar.tsx";
import { Lines } from "./rows.tsx";

type Member = { id: string; name: string; role?: ListedUser["role"] };

/**
 * Who belongs to the household. Admins get the users from the server, with
 * their roles; the phone's copy knows only the names.
 */
export function HouseholdTab() {
  const { t } = useTranslation(["you", "users"]);
  const styles = useThemed(themedStyles);
  const reachable = useServerReachable();
  const errorMessage = useErrorMessage();
  const self = useSession().user;
  const isAdmin = self?.role === "admin";
  const openMenu = useUserMenu();
  const kept = useLocalData(listMembers).items;

  const users = useInfiniteQuery({
    queryKey: usersKey,
    queryFn: ({ pageParam }) =>
      callServer((api) => api.users.$get({ query: { cursor: pageParam } })),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: isAdmin && reachable,
    retry: false,
  });
  const listed = users.data?.pages.flatMap((page) => page.items);
  const members: Member[] =
    listed ?? (kept.length > 0 ? kept : self ? [self] : []);

  return (
    <>
      {users.isFetching && !listed && <ActivityIndicator />}
      {users.error && (
        <AlertText style={styles.error}>{errorMessage(users.error)}</AlertText>
      )}
      <Lines>
        {members.map((member) => {
          const isSelf = member.id === self?.id;
          const role = isSelf ? self?.role : member.role;
          return (
            <View key={member.id} style={styles.row}>
              <Avatar id={member.id} name={member.name} size={36} />
              <View style={styles.text}>
                <Text style={styles.name}>
                  {isSelf
                    ? t("household.self", { name: member.name })
                    : member.name}
                </Text>
                {role === "admin" && (
                  <Text style={styles.tag}>{t("users:roles.admin")}</Text>
                )}
              </View>
              {isAdmin && !isSelf && (
                <MoreButton
                  label={t("users:menu", { name: member.name })}
                  onPress={() => openMenu(member)}
                />
              )}
            </View>
          );
        })}
      </Lines>
      {users.hasNextPage && (
        <SecondaryButton
          label={t("users:loadMore")}
          busy={users.isFetchingNextPage}
          onPress={() => users.fetchNextPage()}
        />
      )}
      {isAdmin && (
        <View style={styles.add}>
          <SecondaryButton
            label={t("household.add")}
            disabled={!reachable}
            onPress={() => router.push("/user")}
          />
          {!reachable && <NeedsServerHint />}
        </View>
      )}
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
    request: (api: Api) => Promise<Res>,
  ) => {
    try {
      await callServer(request);
    } catch (error) {
      showSnackbar({
        message:
          errorCode(error as Error) === "last_admin"
            ? t("lastAdmin")
            : errorMessage(error as Error),
        tone: "error",
      });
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

  return (member: Member) => {
    // Offline the role is not known; the actions are dimmed then anyway.
    const role = member.role === "admin" ? "member" : "admin";
    const roleKey = role === "admin" ? "makeAdmin" : "removeAdmin";
    return showActionMenu({
      title: member.name,
      message: reachable ? undefined : t("sync:needsServer"),
      cancel: t("common:form.cancel"),
      actions: [
        {
          label: t("resetPassword"),
          disabled: !reachable || !member.role,
          onPress: () =>
            router.push({
              pathname: "/reset-password",
              params: { id: member.id },
            }),
        },
        {
          label: t(roleKey),
          disabled: !reachable || !member.role,
          onPress: () =>
            confirm(
              t(`${roleKey}Title`, { name: member.name }),
              t(`${roleKey}Text`, { name: member.name }),
              t(roleKey),
              () =>
                change((api) =>
                  api.users[":id"].role.$put({
                    param: { id: member.id },
                    json: { role },
                  }),
                ),
            ),
        },
        {
          label: t("remove"),
          destructive: true,
          disabled: !reachable || !member.role,
          onPress: () =>
            confirm(
              t("removeTitle", { name: member.name }),
              t("removeText", { name: member.name }),
              t("removeSubmit"),
              () =>
                change((api) =>
                  api.users[":id"].$delete({ param: { id: member.id } }),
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
    error: { fontSize: 14, lineHeight: 20, color: colors.danger },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minHeight: 60,
      paddingVertical: 8,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    text: {
      flex: 1,
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      columnGap: 8,
    },
    name: { flexShrink: 1, fontSize: 17, lineHeight: 22, color: colors.ink },
    tag: {
      overflow: "hidden",
      paddingHorizontal: 8,
      borderRadius: 9,
      backgroundColor: colors.accentTint,
      fontSize: 12,
      lineHeight: 18,
      fontWeight: "500",
      color: colors.accentHover,
    },
    add: { marginTop: 12, gap: 8 },
  }),
);

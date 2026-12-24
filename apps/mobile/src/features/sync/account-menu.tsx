import { router } from "expo-router";
import type { ComponentProps } from "react";
import { useTranslation } from "react-i18next";
import { listRefused, listStuck, waitingCount } from "../../data/queue-list.ts";
import { listChecks } from "../../data/shelf-check.ts";
import { toAddCount } from "../../data/to-add.ts";
import { isToday, useFormat } from "../../format.ts";
import { useColors } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { unsent, useConfirmSignOut } from "../session/confirm-sign-out.ts";
import { signOut, useSession } from "../session/session.ts";
import { Toolbar } from "../shell/toolbar";
import { refresh, useRefreshing, useSyncState } from "./refresh.ts";

type Line = Pick<
  ComponentProps<typeof Toolbar.MenuAction>,
  "icon" | "subtitle" | "onPress"
> & { key: string; title: string };

/**
 * The avatar button and its menu, as an element for a `Toolbar`: the
 * toolbar reads its children's props instead of rendering them, so it takes
 * no component of ours. The badge and the first lines say whether the phone
 * is offline or holds changes the server does not have yet.
 */
export function useAccountMenu() {
  const colors = useColors();
  const { t } = useTranslation([
    "sync",
    "scan",
    "shelf-check",
    "common",
    "genres",
    "downloads",
    "account",
    "support",
  ]);
  const format = useFormat();
  const user = useSession().user;
  const { offline, update, syncedAt } = useSyncState();
  const refreshing = useRefreshing();
  const waiting = useLocalData(waitingCount);
  const refused = useLocalData(listRefused).length;
  const stuck = useLocalData(listStuck).length;
  const toAdd = useLocalData(toAddCount);
  const checks = useLocalData(listChecks);
  const confirmSignOut = useConfirmSignOut();

  const lines: Line[] = [];
  if (offline) {
    lines.push({
      key: "offline",
      icon: "wifi.slash",
      title: t("status.offline"),
      subtitle:
        syncedAt === null
          ? undefined
          : isToday(syncedAt)
            ? t("status.refreshedToday", { time: format.time(syncedAt) })
            : t("status.refreshedOn", { date: format.dateTime(syncedAt) }),
    });
  }
  if (offline) {
    lines.push({
      key: "tryAgain",
      icon: "arrow.clockwise",
      title: refreshing ? t("status.trying") : t("status.tryAgain"),
      onPress: refreshing ? undefined : () => void refresh(),
    });
  }
  if (waiting > 0) {
    lines.push({
      key: "waiting",
      icon: "clock.arrow.circlepath",
      title: t("status.waiting", { count: waiting }),
    });
  }
  if (stuck > 0) {
    lines.push({
      key: "stuck",
      icon: "exclamationmark.arrow.triangle.2.circlepath",
      title: t("status.stuck"),
      subtitle: t("status.stuckCount", { count: stuck }),
      onPress: () => router.push("/not-sent"),
    });
  }
  if (refused > 0) {
    lines.push({
      key: "refused",
      icon: "exclamationmark.triangle",
      title: t("status.notSent"),
      subtitle: t("status.notSentCount", { count: refused }),
      onPress: () => router.push("/not-sent"),
    });
  }
  if (toAdd > 0) {
    lines.push({
      key: "toAdd",
      icon: "barcode.viewfinder",
      title: t("scan:toAdd.title"),
      subtitle: t("scan:toAdd.count", { count: toAdd }),
      onPress: () => router.push("/to-add"),
    });
  }
  for (const { locationId, name, found, total } of checks) {
    lines.push({
      key: `check:${locationId}`,
      icon: "barcode.viewfinder",
      title: t("shelf-check:title", { name }),
      subtitle:
        total > 0 ? t("shelf-check:progress", { found, total }) : undefined,
      onPress: () =>
        router.push({ pathname: "/shelf-check", params: { id: locationId } }),
    });
  }
  if (update) {
    lines.push({
      key: "update",
      icon: "arrow.down.circle",
      title:
        update === "app" ? t("status.updateApp") : t("status.updateServer"),
      subtitle:
        update === "app"
          ? t("status.updateAppHint")
          : t("status.updateServerHint"),
    });
  }

  const badgeColor =
    refused > 0 || stuck > 0 || update !== null
      ? colors.danger
      : offline
        ? colors.ink
        : waiting > 0 || toAdd > 0 || checks.length > 0
          ? colors.inkMuted
          : undefined;

  const askToSignOut = async () => {
    if (user && (await confirmSignOut(user.name, unsent()))) signOut();
  };

  return (
    <Toolbar.Menu
      icon="person.crop.circle"
      accessibilityLabel={t("common:account.menu", { name: user?.name })}
      accessibilityHint={
        lines.map((line) => line.title).join(", ") || undefined
      }
    >
      {badgeColor && <Toolbar.Badge style={{ backgroundColor: badgeColor }} />}
      {lines.length > 0 && (
        <Toolbar.Menu inline>
          {lines.map(({ key, title, onPress, ...line }) => (
            <Toolbar.MenuAction
              key={key}
              {...line}
              // A line that only informs cannot be chosen.
              disabled={!onPress}
              onPress={onPress}
            >
              {title}
            </Toolbar.MenuAction>
          ))}
        </Toolbar.Menu>
      )}
      <Toolbar.Menu inline title={user?.name}>
        <Toolbar.MenuAction
          icon="mappin.and.ellipse"
          onPress={() => router.push("/locations")}
        >
          {t("common:nav.locations")}
        </Toolbar.MenuAction>
        <Toolbar.MenuAction icon="tag" onPress={() => router.push("/genres")}>
          {t("genres:title")}
        </Toolbar.MenuAction>
        <Toolbar.MenuAction
          icon="tray.and.arrow.down"
          onPress={() => router.push("/downloads")}
        >
          {t("downloads:title")}
        </Toolbar.MenuAction>
        <Toolbar.MenuAction
          icon="person.crop.circle"
          onPress={() => router.push("/account")}
        >
          {t("account:title")}
        </Toolbar.MenuAction>
        {user?.role === "admin" && (
          <Toolbar.MenuAction
            icon="person.2"
            onPress={() => router.push("/users")}
          >
            {t("common:account.users")}
          </Toolbar.MenuAction>
        )}
        <Toolbar.MenuAction
          icon="heart"
          onPress={() => router.push("/support")}
        >
          {t("support:menu")}
        </Toolbar.MenuAction>
        <Toolbar.MenuAction
          icon="rectangle.portrait.and.arrow.right"
          destructive
          onPress={askToSignOut}
        >
          {t("common:account.signOut")}
        </Toolbar.MenuAction>
      </Toolbar.Menu>
    </Toolbar.Menu>
  );
}

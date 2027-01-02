import type { Href } from "expo-router";
import { useTranslation } from "react-i18next";
import { listRefused, listStuck, waitingCount } from "../../data/queue-list.ts";
import { listChecks } from "../../data/shelf-check.ts";
import { toAddCount } from "../../data/to-add.ts";
import { isToday, useFormat } from "../../format.ts";
import { useColors } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import type { SymbolName } from "../shell/symbol.tsx";
import { openYou } from "../you/open-you.ts";
import { useHeld } from "./held.ts";
import { refresh, useRefreshing, useSyncState } from "./refresh.ts";
import { useMarkedUntil } from "./waiting-mark.tsx";

export type StatusLine = {
  key: string;
  icon: SymbolName;
  title: string;
  subtitle?: string;
  /** Where the line leads. */
  href?: Href;
  onPress?: () => void;
  /** Something to do about the lines above it, not a state of its own. */
  action?: true;
};

/**
 * Whether the phone is offline or holds changes the server does not have yet:
 * the lines the More screen lists, and the colour of the badge on its tab.
 */
export function useStatus() {
  const colors = useColors();
  const { t } = useTranslation(["sync", "scan", "shelf-check"]);
  const format = useFormat();
  const { offline, update, syncedAt } = useSyncState();
  const refreshing = useRefreshing();
  const markedUntil = useMarkedUntil();
  // Offline nothing is about to be sent, so nothing would only flash up.
  const waiting = useLocalData((db) =>
    offline ? waitingCount(db) : waitingCount(db, markedUntil, Date.now()),
  );
  const refused = useLocalData(listRefused).length;
  const stuck = useLocalData(listStuck).length;
  const { has } = useHeld();
  const toAdd = useLocalData((db) => toAddCount(db, has));
  const checks = useLocalData(listChecks);

  const lines: StatusLine[] = [];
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
    lines.push({
      key: "tryAgain",
      icon: "arrow.clockwise",
      title: refreshing ? t("status.trying") : t("status.tryAgain"),
      onPress: refreshing ? undefined : () => void refresh(),
      action: true,
    });
    // A server that moved looks the same as no connection.
    lines.push({
      key: "changeServer",
      icon: "server.rack",
      title: t("status.changeServer"),
      subtitle: t("status.changeServerHint"),
      onPress: () => openYou("about"),
      action: true,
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
      href: "/you/activity",
    });
  }
  if (refused > 0) {
    lines.push({
      key: "refused",
      icon: "exclamationmark.triangle",
      title: t("status.notSent"),
      subtitle: t("status.notSentCount", { count: refused }),
      href: "/you/activity",
    });
  }
  if (toAdd > 0) {
    lines.push({
      key: "toAdd",
      icon: "barcode.viewfinder",
      title: t("scan:toAdd.title"),
      subtitle: t("scan:toAdd.count", { count: toAdd }),
      href: "/you/activity",
    });
  }
  for (const { locationId, name, found, total } of checks) {
    lines.push({
      key: `check:${locationId}`,
      icon: "barcode.viewfinder",
      title: t("shelf-check:title", { name }),
      subtitle:
        total > 0 ? t("shelf-check:progress", { found, total }) : undefined,
      href: { pathname: "/shelf-check", params: { id: locationId } },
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

  return { lines, badgeColor };
}

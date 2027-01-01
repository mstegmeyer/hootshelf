import { router, useNavigation } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, type HostInstance, StyleSheet, Text, View } from "react-native";
import {
  type DownloadItem,
  listDownloads,
  mobileDataAllowed,
} from "../../data/downloads.ts";
import { listRefused, listStuck, waitingCount } from "../../data/queue-list.ts";
import { isToday, useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { BookCover } from "../books/book-cover.tsx";
import { setMobileData } from "../downloads/downloads.ts";
import { removeAllDownloads, removeLater } from "../downloads/files.ts";
import {
  allowInSettings,
  setLoanReminders,
  useRemindersState,
} from "../loans/reminders.ts";
import { Unreachable } from "../server/call.ts";
import { ActionButton } from "../shell/action-button.tsx";
import { RowButton, TextButton } from "../shell/form-controls.tsx";
import { HeldRow } from "../shell/held-row.tsx";
import { useAction } from "../shell/use-action.ts";
import { type HeldKey, heldDeletions, useHeld } from "../sync/held.ts";
import { refresh, useSyncState } from "../sync/refresh.ts";
import { useMarkedUntil } from "../sync/waiting-mark.tsx";
import { InfoRow, Lines, LinesTitle, SwitchRow } from "./rows.tsx";

/** How this phone stands with the server, and what belongs to it alone. */
export function ThisPhoneTab() {
  const { t } = useTranslation(["you", "loans", "scan"]);
  const mobileData = useLocalData(mobileDataAllowed);
  const reminders = useRemindersState();
  const areBlocked = reminders === "blocked";

  return (
    <>
      <Lines>
        <ServerRow />
        <SwitchRow
          title={t("phone.loans")}
          hint={
            areBlocked ? t("loans:dueReminders.denied") : t("phone.loansHint")
          }
          value={reminders === "on"}
          disabled={areBlocked}
          onChange={(on) => void setLoanReminders(on)}
        />
        {areBlocked && (
          <View style={styles.openSettings}>
            <TextButton
              label={t("scan:openSettings")}
              onPress={allowInSettings}
            />
          </View>
        )}
        <SwitchRow
          title={t("phone.mobileData")}
          hint={t("phone.mobileDataHint")}
          value={mobileData}
          onChange={setMobileData}
        />
      </Lines>
      <Kept />
    </>
  );
}

function ServerRow() {
  // A check that failed says so until the phone is back online.
  const [recovered, setRecovered] = useState(0);
  return (
    <ServerCheck
      key={recovered}
      onStale={() => setRecovered((count) => count + 1)}
    />
  );
}

function ServerCheck({ onStale }: { onStale: () => void }) {
  const { t } = useTranslation(["you", "sync"]);
  const { offline, update } = useSyncState();
  const checked = useLastChecked();
  const markedUntil = useMarkedUntil();
  // What was changed a moment ago is about to be sent.
  const waiting = useLocalData((db) =>
    offline ? waitingCount(db) : waitingCount(db, markedUntil, Date.now()),
  );
  const refused = useLocalData(listRefused).length;
  const stuck = useLocalData(listStuck).length;
  const waits = t("phone.waiting", { count: waiting });
  const check = useAction({
    run: async () => {
      if (!(await refresh())) throw new Unreachable();
    },
    // The server may have answered, only not with the library.
    errorMessage: () => t("phone.checkFailed"),
  });
  const wasOffline = useRef(offline);
  useEffect(() => {
    const isBack = wasOffline.current && !offline;
    wasOffline.current = offline;
    if (isBack && check.phase === "failed") onStale();
  }, [offline, check.phase, onStale]);
  const openNotSent = useOpenNotSent();

  const isNotSent = !offline && !update && refused + stuck > 0;
  const [title, hint] = offline
    ? [t("phone.unreachable"), waiting > 0 ? waits : t("phone.nothingWaiting")]
    : update === "app"
      ? [t("sync:status.updateApp"), t("sync:status.updateAppHint")]
      : update === "server"
        ? [t("sync:status.updateServer"), t("sync:status.updateServerHint")]
        : refused > 0
          ? [
              t("sync:status.notSent"),
              t("sync:status.notSentCount", { count: refused }),
            ]
          : stuck > 0
            ? [
                t("sync:status.stuck"),
                t("sync:status.stuckCount", { count: stuck }),
              ]
            : check.phase === "failed"
              ? [t("phone.checkFailed"), checked]
              : [waiting > 0 ? waits : t("phone.synced"), checked];

  return (
    <InfoRow
      icon={offline ? "wifi.slash" : "arrow.clockwise"}
      title={title}
      hint={hint}
      onPress={isNotSent ? openNotSent : undefined}
    >
      <ActionButton
        action={check}
        variant="secondary"
        words={{
          idle: offline ? t("sync:status.tryAgain") : t("phone.check"),
          done: t("phone.checked"),
        }}
      />
    </InfoRow>
  );
}

/** Opens the list of the changes that did not go out. */
function useOpenNotSent() {
  const navigation = useNavigation();
  return () => {
    // Already under this page, it is gone back to; a second one would pile up.
    const isUnder = navigation
      .getParent()
      ?.getState()
      .routes.some(({ name }) => name === "not-sent");
    if (isUnder) router.dismissTo("/not-sent");
    else router.push("/not-sent");
  };
}

const justNowMs = 60_000;

/** When the phone last had everything from the server, in words that age. */
function useLastChecked() {
  const { t } = useTranslation("you");
  const format = useFormat();
  const { syncedAt } = useSyncState();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (syncedAt === null) return;
    setNow(Date.now());
    const left = syncedAt + justNowMs - Date.now();
    if (left <= 0) return;
    const timer = setTimeout(() => setNow(Date.now()), left);
    return () => clearTimeout(timer);
  }, [syncedAt]);

  if (syncedAt === null) return undefined;
  if (now - syncedAt < justNowMs) return t("phone.checkedNow");
  return isToday(syncedAt)
    ? t("phone.checkedToday", { time: format.time(syncedAt) })
    : t("phone.checkedOn", { date: format.dateTime(syncedAt) });
}

const heldKey = (fileId: string): HeldKey => `download:${fileId}`;

/** The e-books and audiobooks on this phone. */
function Kept() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["you", "downloads", "common"]);
  const format = useFormat();
  const { has } = useHeld();
  const items = useLocalData(listDownloads);
  const staying = items.filter(({ fileId }) => !has(heldKey(fileId)));
  const size = staying.reduce((sum, item) => sum + item.size, 0);

  const removeAll = () => {
    // Gone now, so their own undo must not bring a row back.
    for (const { fileId } of items) heldDeletions.drop(heldKey(fileId));
    removeAllDownloads();
  };
  const askToRemoveAll = () =>
    Alert.alert(t("downloads:removeAllTitle"), t("downloads:removeAllText"), [
      { text: t("common:form.cancel"), style: "cancel" },
      {
        text: t("downloads:removeAllSubmit"),
        style: "destructive",
        onPress: removeAll,
      },
    ]);

  return (
    <>
      <LinesTitle title={t("phone.kept")}>
        {staying.length > 0 && (
          <TextButton
            label={t("downloads:removeAll")}
            danger
            onPress={askToRemoveAll}
          />
        )}
      </LinesTitle>
      {items.length === 0 ? (
        <Text style={styles.none}>{t("phone.keptNone")}</Text>
      ) : (
        <>
          <Lines>
            {items.map((item) => (
              <KeptRow key={item.fileId} item={item} />
            ))}
          </Lines>
          <Text style={styles.total}>
            {t("downloads:total", { size: format.fileSize(size) })}
          </Text>
        </>
      )}
    </>
  );
}

function KeptRow({
  item: { fileId, bookId, title, thumbnailUrl, format: kind, size },
}: {
  item: DownloadItem;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["you", "downloads", "books", "audiobooks"]);
  const format = useFormat();
  const { hold } = useHeld();
  const name = useRef<HostInstance>(null);
  const bytes = format.fileSize(size);

  const remove = () => {
    const carryOut = removeLater(fileId);
    hold({
      keys: [heldKey(fileId)],
      name: title,
      send: async () => carryOut(),
      refresh: null,
    });
  };

  return (
    <HeldRow
      held={heldKey(fileId)}
      label={t("phone.removed", { title })}
      nameRef={name}
      slimStyle={styles.line}
    >
      <View style={[styles.row, styles.line]}>
        <BookCover
          id={bookId}
          title={title}
          authors={[]}
          thumbnailUrl={thumbnailUrl}
          size="spine"
          width={34}
        />
        <View style={styles.text}>
          <Text ref={name} style={styles.title} numberOfLines={2}>
            {title}
          </Text>
          <Text style={styles.size}>
            {kind === "audio"
              ? t("audiobooks:downloads.row", { size: bytes })
              : t("books:ebook.file", {
                  format: kind.toUpperCase(),
                  size: bytes,
                })}
          </Text>
        </View>
        <RowButton
          label={t("downloads:removeOne")}
          accessibilityLabel={t("downloads:removeOneLabel", { title })}
          onPress={remove}
        />
      </View>
    </HeldRow>
  );
}

const styles = StyleSheet.create({
  openSettings: { alignItems: "flex-start", paddingBottom: 8 },
});

const themedStyles = themed((colors) =>
  StyleSheet.create({
    line: { borderTopWidth: 1, borderTopColor: colors.border },
    // The button goes below where large words leave no room beside them.
    row: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      columnGap: 14,
      rowGap: 8,
      paddingVertical: 8,
    },
    text: { flexGrow: 1, flexShrink: 1, flexBasis: 130, gap: 2 },
    title: { fontSize: 17, lineHeight: 22, color: colors.ink },
    size: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.inkMuted,
      fontVariant: ["tabular-nums"],
    },
    total: {
      paddingTop: 10,
      fontSize: 14,
      lineHeight: 20,
      color: colors.inkMuted,
    },
    none: { fontSize: 15, lineHeight: 21, color: colors.inkMuted },
  }),
);

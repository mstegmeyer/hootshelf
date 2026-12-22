import { toIsoDate } from "@hootshelf/core";
import { useMutation } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Switch, Text, View } from "react-native";
import { getMyReading } from "../../data/reading.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { callServer, useErrorMessage } from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { useSession } from "../session/session.ts";
import { PrimaryButton } from "../shell/form-controls.tsx";
import { useCloseWhileOpen } from "../shell/only-while-open.ts";
import { DateField, RefusalText, SheetContent } from "../shell/sheet.tsx";
import { refresh, useServerReachable } from "../sync/refresh.ts";

/**
 * Changes the start date of the current read-through, or forgets it, as the
 * web's date dialog. Unlike the finish date it needs the server.
 */
export function StartDateSheet() {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { bookId } = useLocalSearchParams<{ bookId: string }>();
  const { t } = useTranslation(["reading", "common"]);
  const errorMessage = useErrorMessage();
  const reachable = useServerReachable();
  const userId = useSession().user?.id ?? "";
  const startedOn =
    useLocalData((db) => getMyReading(db, userId, bookId))?.current
      ?.startedOn ?? null;
  const [date, setDate] = useState(() => startedOn ?? toIsoDate(new Date()));
  const [unknown, setUnknown] = useState(startedOn === null);
  const close = useCloseWhileOpen();
  const save = useMutation({
    mutationFn: async () => {
      await callServer((api) =>
        api.reading.books[":bookId"]["start-date"].$put({
          param: { bookId },
          json: { date: unknown ? null : date },
        }),
      );
      await refresh();
    },
    onSuccess: close,
  });

  return (
    <SheetContent
      title={t("startDate.title")}
      footer={
        <>
          <RefusalText message={save.error && errorMessage(save.error)} />
          <PrimaryButton
            label={t("common:form.save")}
            busy={save.isPending}
            disabled={!reachable}
            onPress={() => save.mutate()}
          />
          {!reachable && <NeedsServerHint />}
        </>
      }
    >
      <DateField
        label={t("startDate.date")}
        value={date}
        onChange={setDate}
        maximumDate={toIsoDate(new Date())}
        disabled={unknown}
      />
      <View style={styles.unknown}>
        <Text style={styles.unknownLabel}>{t("startDate.unknown")}</Text>
        <Switch
          accessibilityLabel={t("startDate.unknown")}
          value={unknown}
          onValueChange={setUnknown}
          trackColor={{ true: colors.accent }}
        />
      </View>
    </SheetContent>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    unknown: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      minHeight: 44,
    },
    unknownLabel: {
      flexShrink: 1,
      fontSize: 15,
      lineHeight: 20,
      color: colors.ink,
    },
  }),
);

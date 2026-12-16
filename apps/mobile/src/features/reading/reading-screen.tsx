import { Stack } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { listFinished } from "../../data/reading.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useMiniPlayerInset } from "../player/mini-player.tsx";
import { useSession } from "../session/session.ts";
import { SegmentedControl } from "../shell/segmented-control.tsx";
import { TwoPane } from "../shell/two-pane.tsx";
import { NotLoaded } from "../sync/not-loaded.tsx";
import { useLoadState, usePullToRefresh } from "../sync/refresh.ts";
import { AbandonedReads } from "./abandoned-reads.tsx";
import { CurrentReading } from "./current-reading.tsx";
import { FinishedReads } from "./finished-reads.tsx";
import { UpNext, WantSection } from "./want-to-read.tsx";

const segments = ["reading", "want", "finished", "abandoned"] as const;
type Segment = (typeof segments)[number];

/** The four reading lists of the web's Reading page at phone width. */
export function ReadingScreen() {
  const { t } = useTranslation("common");
  const state = useLoadState();
  return (
    <TwoPane tab="reading">
      {state === "loaded" ? (
        <ReadingLists />
      ) : (
        <NotLoaded state={state} title={t("nav.reading")} />
      )}
    </TwoPane>
  );
}

function ReadingLists() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["reading", "common"]);
  const user = useSession().user;
  const year = new Date().getFullYear();
  const finished = useLocalData((db) =>
    listFinished(db, user?.id ?? "", year),
  ).total;
  const [segment, setSegment] = useState<Segment>("reading");
  const { refreshing, onRefresh } = usePullToRefresh();
  const miniInset = useMiniPlayerInset();

  return (
    <>
      <Stack.Screen options={{ title: t("common:nav.reading") }} />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[styles.content, { marginBottom: miniInset }]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        <View style={styles.header}>
          {user && (
            <Text style={styles.subtitle}>
              {t("subtitle", { name: user.name, count: finished, year })}
            </Text>
          )}
          <SegmentedControl
            label={t("tabs.label")}
            value={segment}
            options={segments.map((value) => ({
              value,
              label: t(`tabs.${value}`),
            }))}
            onChange={setSegment}
          />
        </View>
        {segment === "reading" && (
          <>
            <CurrentReading />
            <UpNext />
          </>
        )}
        {segment === "want" && (
          <>
            <WantSection reach="within" />
            <WantSection reach="wishlist" />
          </>
        )}
        {segment === "finished" && <FinishedReads />}
        {segment === "abandoned" && <AbandonedReads />}
      </ScrollView>
    </>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: { padding: 16, paddingBottom: 32, gap: 28 },
    header: { gap: 12 },
    subtitle: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
  }),
);

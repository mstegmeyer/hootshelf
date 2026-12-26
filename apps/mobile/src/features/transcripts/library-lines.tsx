import { lineQuery } from "@hootshelf/core";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import { fonts } from "../../theme.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLibraryQuery } from "../library/library-query.ts";
import { RowButton } from "../shell/form-controls.tsx";
import { useServerReachable, useSyncState } from "../sync/refresh.ts";
import { LineHitRow } from "./line-hits.tsx";
import { linesQuery } from "./queries.ts";

const shown = 3;
const typingPauseMs = 300;

/** Lines from audiobooks that fit the Library's search, below its books. */
export function LibraryLines() {
  const offered = useSyncState().transcripts;
  const reachable = useServerReachable();
  const { q = "" } = useLibraryQuery();
  // The books come from the phone with every key, the lines from the server.
  const [asked, setAsked] = useState(q);
  useEffect(() => {
    const timer = setTimeout(() => setAsked(q), typingPauseMs);
    return () => clearTimeout(timer);
  }, [q]);
  // Unmounted while too short, so no earlier hits come back with new words.
  if (!offered || !reachable || !lineQuery(q) || !lineQuery(asked)) return null;
  return <Lines q={asked} />;
}

function Lines({ q }: { q: string }) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("transcripts");
  const { q: _q, sort: _sort, ...filters } = useLibraryQuery();
  const { data } = useQuery(linesQuery(q, shown, filters));
  // An error stays silent: the search for books does not depend on it.
  if (!data || data.items.length === 0) return null;
  return (
    <View style={styles.lines}>
      <Text accessibilityRole="header" style={styles.heading}>
        {t("inAudiobooks")}
      </Text>
      {data.items.map((hit) => (
        <LineHitRow
          key={`${hit.fileId} ${hit.start} ${hit.text}`}
          hit={hit}
          onPlaying={() => router.push("/player")}
        />
      ))}
      {data.items.length === shown && (
        <View style={styles.all}>
          <RowButton
            label={t("showAll")}
            onPress={() =>
              router.push({ pathname: "/search-lines", params: { q } })
            }
          />
        </View>
      )}
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    lines: { marginTop: 16, paddingHorizontal: 6 },
    heading: {
      fontFamily: fonts.title,
      fontSize: 18,
      lineHeight: 24,
      paddingBottom: 4,
      color: colors.ink,
    },
    all: { alignItems: "flex-start", paddingTop: 8 },
  }),
);

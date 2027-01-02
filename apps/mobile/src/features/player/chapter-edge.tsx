import { clock } from "@hootshelf/core";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { PanResponder, StyleSheet, Text, View } from "react-native";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { EdgeBar } from "../reading/edge-bar.tsx";
import { thumbGrip, valueAt } from "../shell/slider-math.ts";
import { TouchHold } from "../shell/touch-hold";
import { whenInterrupted } from "../shell/while-active.ts";
import { chapterTicks } from "./player-layout.ts";
import { type PlayerSession, seekTo } from "./player-session.ts";
import { useSmoothTime } from "./smooth-time.ts";

/** How far a screen reader's swipe moves. */
const swipeMs = 10_000;

/**
 * The whole audiobook as an edge with its chapters: dragged to move, and read
 * with the time behind and the time to come under it.
 */
export function ChapterEdge({
  session,
  marks,
}: {
  session: PlayerSession;
  /** The times of the bookmarks. */
  marks: number[];
}) {
  const styles = useThemed(themedStyles);
  const colors = useColors();
  const { t } = useTranslation("audiobooks");
  const duration = Math.max(1, session.line.duration);
  const time = useSmoothTime(
    session.time,
    session.playing,
    session.rate,
    duration,
  );
  const [scrub, setScrub] = useState<number | null>(null);
  const shown = scrub ?? Math.min(duration, Math.max(0, time));

  const width = useRef(1);
  const drag = useRef({ left: 0, grip: 0, to: 0, fileId: "", moved: false });
  const latest = useRef({ session, duration, shown });
  latest.current = { session, duration, shown };
  const held = useRef(false);

  const [pan] = useState(() => {
    const limits = () => ({ min: 0, max: latest.current.duration });
    const move = (pageX: number) => {
      const { left, grip } = drag.current;
      drag.current.to = valueAt(pageX - grip, left, width.current, limits());
      setScrub(drag.current.to);
    };
    const end = () => {
      if (!held.current) return;
      held.current = false;
      setScrub(null);
      // Another book may have taken the player meanwhile.
      const { fileId, to, moved } = drag.current;
      if (moved && latest.current.session.fileId === fileId) seekTo(to);
    };
    const responder = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: ({ nativeEvent: { pageX, locationX } }) => {
        const left = pageX - locationX;
        const grip = thumbGrip(
          pageX,
          left,
          width.current,
          latest.current.shown,
          limits(),
        );
        held.current = true;
        drag.current = {
          left,
          grip: grip ?? 0,
          to: latest.current.shown,
          fileId: latest.current.session.fileId,
          moved: grip === null,
        };
        if (grip === null) move(pageX);
        else setScrub(latest.current.shown);
      },
      onPanResponderMove: (_, { moveX, dx }) => {
        if (!held.current) return;
        if (dx !== 0) drag.current.moved = true;
        if (drag.current.moved) move(moveX);
      },
      onPanResponderRelease: end,
      onPanResponderTerminate: end,
    });
    return { handlers: responder.panHandlers, end };
  });
  // A call or the app switcher keeps where the finger had got to.
  useEffect(() => whenInterrupted(pan.end), [pan]);

  return (
    <View>
      <TouchHold>
        <View
          {...pan.handlers}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={t("player.bookPosition")}
          accessibilityValue={{ text: clock(shown) }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={({ nativeEvent: { actionName } }) =>
            seekTo(
              latest.current.session.time +
                (actionName === "increment" ? swipeMs : -swipeMs),
            )
          }
          style={styles.touch}
        >
          <EdgeBar
            share={shown / duration}
            held={scrub !== null}
            place={clock(shown)}
            onWidth={(value) => {
              width.current = Math.max(1, value);
            }}
            colors={colors}
            ticks={chapterTicks(session.line.chapters, duration)}
            marks={marks.map((mark) => mark / duration)}
          />
        </View>
      </TouchHold>
      <View style={styles.times}>
        <Text style={styles.time}>{clock(shown)}</Text>
        <Text style={styles.time}>{`−${clock(duration - shown)}`}</Text>
      </View>
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    touch: { minHeight: 44, justifyContent: "center" },
    times: {
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "space-between",
      marginTop: -4,
    },
    time: {
      fontSize: 14,
      lineHeight: 19,
      color: colors.inkMuted,
      fontVariant: ["tabular-nums"],
    },
  }),
);

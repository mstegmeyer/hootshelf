import { useEffect } from "react";
import { StyleSheet } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { getBook } from "../../data/library.ts";
import { useLocalData } from "../../use-local-data.ts";
import { BookCover } from "../books/book-cover.tsx";
import { useSession } from "../session/session.ts";
import type { PlayerSession } from "./player-session.ts";

/** How sheets come up. */
const sheetSpring = { mass: 1, stiffness: 700, damping: 48 };
/** The mini player's cover was about this wide, and the large one grows out of it. */
const small = 44;

/** The cover in the large player. With `grows` it does so as it appears, with the sheet. */
export function PlayerCover({
  session,
  width,
  grows = false,
}: {
  session: PlayerSession;
  width: number;
  grows?: boolean;
}) {
  const userId = useSession().user?.id ?? "";
  const coverUrl = useLocalData(
    (db) => getBook(db, session.bookId, userId)?.coverUrl,
  );
  const still = useReducedMotion();
  const scale = useSharedValue(grows && !still ? small / width : 1);
  useEffect(() => {
    scale.value = withSpring(1, sheetSpring);
  }, [scale]);
  const grown = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View pointerEvents="none" style={[styles.shadow, grown]}>
      <BookCover
        id={session.bookId}
        title={session.title}
        authors={session.authors}
        thumbnailUrl={session.thumbnailUrl}
        coverUrl={width > small * 2 ? coverUrl : undefined}
        size={width > small * 2 ? "page" : "small"}
        width={width}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  shadow: {
    borderRadius: 5,
    boxShadow: "0 18px 30px -12px rgba(0, 0, 0, 0.6)",
  },
});

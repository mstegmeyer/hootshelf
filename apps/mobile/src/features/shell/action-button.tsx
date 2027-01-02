import type { ActionPhase } from "@hootshelf/core";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type StyleProp,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from "react-native";
import Animated, {
  FadeInDown,
  LayoutAnimationConfig,
} from "react-native-reanimated";
import { corners } from "../../theme.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { type ActionWord, actionWord, usualWords } from "./action-word.ts";
import { useAnnounce } from "./announce.tsx";
import { feel } from "./feel.ts";
import {
  buttonSpring,
  mainButtonHeight,
  SpringPressable,
} from "./form-controls.tsx";
import { Ring, ringSize } from "./ring.tsx";
import { PlatformSymbol, type SymbolName } from "./symbol.tsx";
import type { ButtonAction } from "./use-action.ts";

const felt: Partial<Record<ActionPhase, Parameters<typeof feel>[0]>> = {
  done: "done",
  undone: "press",
  failed: "failed",
};

const wordIn = FadeInDown.springify()
  .mass(buttonSpring.mass)
  .stiffness(buttonSpring.stiffness)
  .damping(buttonSpring.damping)
  .withInitialValues({ opacity: 0, transform: [{ translateY: 9 }] });

/**
 * A button that says how its action went and then offers to take it back, if
 * the action has an undo. It is as wide as the longest of its usual words from
 * the start, so that it does not move what stands beside it.
 */
export function ActionButton({
  action,
  icon,
  words,
  about,
  variant = "primary",
  wide = false,
  style,
}: {
  action: ButtonAction;
  /** Before the word until the button is pressed. */
  icon?: SymbolName;
  words: { idle: string; done: string };
  /** The thing the button is about, said after its word by a screen reader. */
  about?: string;
  variant?: "primary" | "secondary";
  /** For one across a sheet or card, the size of a `PrimaryButton`. */
  wide?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { t } = useTranslation("common");
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { phase, error, errorMessage } = action;

  const [before, setBefore] = useState<ActionWord>("idle");
  const word = actionWord(phase, before);
  if (word !== before) setBefore(word);

  const texts: Record<ActionWord, string> = {
    ...words,
    undo: t("action.undo"),
    undone: t("action.undone"),
    retry: t("errors.retry"),
  };
  const spoken =
    about === undefined
      ? texts[word]
      : t("action.about", { word: texts[word], about });

  useEffect(() => {
    const what = felt[phase];
    if (what) feel(what);
  }, [phase]);
  const isOver = word === "done" || word === "undone";
  // Also "Undo", which takes the place of what was just said to be done.
  useAnnounce(
    error ? errorMessage(error) : (isOver || phase === "undo") && spoken,
  );

  const failed = word === "retry";
  const primary = variant === "primary";
  const color = failed ? colors.danger : primary ? colors.onAccent : colors.ink;
  const labelStyle = [
    styles.label,
    primary && styles.primaryLabel,
    wide && styles.wideLabel,
    { color },
  ];

  return (
    <SpringPressable
      label={spoken}
      busy={phase === "pressed" || phase === "working"}
      resting={isOver}
      style={[
        styles.button,
        wide && styles.wide,
        primary ? styles.primary : styles.secondary,
        failed && styles.failed,
        style,
      ]}
      pressedStyle={
        primary && !failed ? styles.primaryPressed : styles.secondaryPressed
      }
      onPress={action.press}
    >
      <View style={styles.words}>
        {usualWords(action.undoMs !== undefined).map((each) => (
          <View key={each} style={[styles.word, styles.onlyWidth]}>
            {(each !== "idle" || icon) && <View style={styles.mark} />}
            <Text style={labelStyle}>{texts[each]}</Text>
          </View>
        ))}
        <LayoutAnimationConfig skipEntering>
          <Animated.View key={word} entering={wordIn} style={styles.word}>
            <Mark
              word={word}
              working={phase === "working"}
              undoMs={action.runsOut ? action.undoMs : undefined}
              icon={icon}
              color={color}
            />
            <Text style={labelStyle}>{texts[word]}</Text>
          </Animated.View>
        </LayoutAnimationConfig>
      </View>
    </SpringPressable>
  );
}

/** What stands before the word: the button's icon, then how it goes. */
function Mark({
  word,
  working,
  undoMs,
  icon,
  color,
}: {
  word: ActionWord;
  working: boolean;
  /** Missing when the offer does not run out. */
  undoMs?: number;
  icon?: SymbolName;
  color: string;
}) {
  if (working) return <Ring phase="working" color={color} />;
  if (word === "undo") {
    return undoMs && <Ring phase="undo" ms={undoMs} color={color} />;
  }
  if (word === "done" || word === "undone")
    return <Ring phase="done" color={color} />;
  const symbol = word === "retry" ? "exclamationmark.circle" : icon;
  return (
    symbol && <PlatformSymbol name={symbol} size={ringSize} color={color} />
  );
}

/**
 * Why the action failed, for the place under or beside its button. It is only
 * shown: the button has spoken it, wherever this stands.
 */
export function ActionReason({ action }: { action: ButtonAction }) {
  const styles = useThemed(themedStyles);
  if (!action.error) return null;
  return <Text style={styles.reason}>{action.errorMessage(action.error)}</Text>;
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    button: {
      minHeight: 44,
      paddingVertical: 6,
      paddingHorizontal: 14,
      borderWidth: 1,
      borderRadius: corners.button,
      alignItems: "center",
      justifyContent: "center",
    },
    wide: { minHeight: mainButtonHeight },
    primary: { borderColor: colors.accent, backgroundColor: colors.accent },
    primaryPressed: {
      borderColor: colors.accentHover,
      backgroundColor: colors.accentHover,
    },
    secondary: {
      borderColor: colors.control,
      backgroundColor: colors.surface,
    },
    secondaryPressed: { backgroundColor: colors.ground },
    failed: { borderColor: colors.danger, backgroundColor: colors.surface },
    // Otherwise a word that wraps takes the whole width and its mark comes on top.
    words: { maxWidth: "100%" },
    word: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
    },
    onlyWidth: { height: 0, opacity: 0 },
    mark: { width: ringSize },
    label: {
      flexShrink: 1,
      textAlign: "center",
      fontSize: 15,
      fontWeight: "500",
    },
    primaryLabel: { fontWeight: "600" },
    wideLabel: { fontSize: 16 },
    reason: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: "500",
      color: colors.danger,
    },
  }),
);

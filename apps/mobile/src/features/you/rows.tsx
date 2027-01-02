import type { ReactNode } from "react";
import { Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { Chevron } from "../shell/chevron.tsx";
import { useTakesLong } from "../shell/form-controls.tsx";
import { pageMargin } from "../shell/layout.ts";
import { Ring, ringSize } from "../shell/ring.tsx";
import { PlatformSymbol, type SymbolName } from "../shell/symbol.tsx";

/**
 * Rows one under the other, each with the line above it. This hides the
 * topmost one, whichever row that belongs to once another has closed.
 */
export function Lines({ children }: { children: ReactNode }) {
  const styles = useThemed(themedStyles);
  return (
    <View style={styles.clipped}>
      <View style={styles.underLine}>{children}</View>
    </View>
  );
}

/** A smaller heading above `Lines`, with a button beside it where there is room. */
export function LinesTitle({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  const styles = useThemed(themedStyles);
  return (
    <View style={styles.heading}>
      <Text style={styles.headingText} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

/** What something is or does, with a button or a picture beside it. */
export function InfoRow({
  icon,
  title,
  hint,
  strong = false,
  onPress,
  children,
}: {
  icon?: SymbolName;
  title: string;
  hint?: string;
  /** For the name of a setting. */
  strong?: boolean;
  /** Where the words lead, beside the button. */
  onPress?: () => void;
  children?: ReactNode;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const words = (
    <>
      <Text style={[styles.title, strong && styles.strong]}>{title}</Text>
      {hint && <Text style={styles.hint}>{hint}</Text>}
    </>
  );
  return (
    <View style={[styles.row, styles.wrapping]}>
      {icon && (
        <PlatformSymbol name={icon} size={22} color={colors.inkMuted} contain />
      )}
      {onPress ? (
        <Pressable
          accessibilityRole="button"
          onPress={onPress}
          style={({ pressed }) => [styles.text, pressed && styles.pressed]}
        >
          <View style={styles.leading}>
            <View style={styles.leadingWords}>{words}</View>
            <Chevron direction="right" />
          </View>
        </Pressable>
      ) : (
        <View accessible style={styles.text}>
          {words}
        </View>
      )}
      {children}
    </View>
  );
}

/** A setting that is on or off and saves itself. */
export function SwitchRow({
  title,
  hint,
  value,
  disabled = false,
  onChange,
}: {
  title: string;
  hint: string;
  value: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  return (
    <View style={styles.row}>
      <View style={styles.text}>
        <Text style={[styles.title, styles.strong]}>{title}</Text>
        <Text style={styles.hint}>{hint}</Text>
      </View>
      <Switch
        accessibilityLabel={title}
        accessibilityHint={hint}
        value={value}
        disabled={disabled}
        onValueChange={onChange}
        trackColor={{ true: colors.accent }}
      />
    </View>
  );
}

/** A row that leads somewhere or does something. */
export function LinkRow({
  icon,
  title,
  hint,
  leads = "page",
  danger = false,
  busy = false,
  onPress,
}: {
  icon: SymbolName;
  title: string;
  hint?: string;
  /** To a page in here, to the browser, or nowhere. */
  leads?: "page" | "browser" | "nowhere";
  danger?: boolean;
  /** It is under way and takes no press. */
  busy?: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const takesLong = useTakesLong(busy);
  const color = danger ? colors.danger : colors.inkMuted;
  return (
    <Pressable
      accessibilityRole={leads === "browser" ? "link" : "button"}
      // Otherwise iOS reads out the symbol's own name in between.
      accessibilityLabel={[title, hint].filter(Boolean).join(", ")}
      // Not the prop `disabled`: a screen reader or a keyboard would lose its place.
      accessibilityState={{ busy, disabled: busy }}
      onPress={busy ? undefined : onPress}
      style={({ pressed }) => [styles.row, pressed && !busy && styles.pressed]}
    >
      {takesLong ? (
        <View style={styles.ring}>
          <Ring phase="working" color={color} />
        </View>
      ) : (
        <PlatformSymbol name={icon} size={22} color={color} contain />
      )}
      <View style={styles.text}>
        <Text style={[styles.title, danger && styles.danger]}>{title}</Text>
        {hint && <Text style={styles.hint}>{hint}</Text>}
      </View>
      {leads === "page" && <Chevron direction="right" />}
      {leads === "browser" && (
        <PlatformSymbol
          name="arrow.up.right"
          size={14}
          color={colors.inkMuted}
        />
      )}
    </Pressable>
  );
}

/** What there is to know below the rows. */
export function Note({ children }: { children: string }) {
  const styles = useThemed(themedStyles);
  return <Text style={styles.note}>{children}</Text>;
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    // Hides the line above the first row, but not the box around a name that is
    // typed in, which begins left of the rows.
    clipped: {
      overflow: "hidden",
      marginHorizontal: -pageMargin,
      paddingHorizontal: pageMargin,
    },
    underLine: { marginTop: -1 },
    heading: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      justifyContent: "space-between",
      columnGap: 12,
      minHeight: 44,
      marginTop: 10,
    },
    headingText: {
      fontSize: 15,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.inkMuted,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      columnGap: 14,
      rowGap: 8,
      minHeight: 60,
      paddingVertical: 8,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    // The button goes below where large words leave no room beside them.
    wrapping: { flexWrap: "wrap" },
    // In the icon's place, which it must not change.
    ring: { width: 22, height: ringSize, alignItems: "center" },
    pressed: { opacity: 0.5 },
    text: { flexGrow: 1, flexShrink: 1, flexBasis: 150, gap: 2 },
    leading: { flexDirection: "row", alignItems: "center", gap: 8 },
    leadingWords: { flex: 1, gap: 2 },
    title: { fontSize: 17, lineHeight: 22, color: colors.ink },
    strong: { fontWeight: "600" },
    danger: { color: colors.danger },
    hint: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    note: {
      marginTop: 16,
      fontSize: 15,
      lineHeight: 21,
      color: colors.inkMuted,
    },
  }),
);

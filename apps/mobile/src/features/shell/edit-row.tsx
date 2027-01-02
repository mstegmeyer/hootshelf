import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { Ring } from "./ring.tsx";
import { PlatformSymbol } from "./symbol.tsx";

/**
 * One value of a list that is changed where it is read: pressed, its field
 * takes its place, with a button that saves it.
 */
export function EditRow({
  label,
  value,
  empty,
  detail,
  lines,
  stacked,
  first = false,
  saving = false,
  field,
  aside,
  onOpen,
  onSave,
  children,
}: {
  label: string;
  /** Null for none, which `empty` says in grey. */
  value: string | null;
  empty?: string;
  /** A second line under the value. */
  detail?: string;
  /** Of a long value, as many as are shown. */
  lines?: number;
  /** The label above the value, for large text. */
  stacked: boolean;
  first?: boolean;
  saving?: boolean;
  /** Shown in place of the value while the row is typed in. */
  field?: ReactNode;
  /** Beside the row, as its "Undo". */
  aside?: ReactNode;
  /** Missing where the value cannot be changed. */
  onOpen?: () => void;
  onSave?: () => void;
  /** Under the row: why it was refused, what a catalogue has. */
  children?: ReactNode;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["books", "common"]);
  const name = (
    <Text style={[styles.label, !stacked && styles.labelBeside]}>{label}</Text>
  );
  const shown = (
    <View style={!stacked && styles.value}>
      <Text
        style={[styles.valueText, value === null && styles.empty]}
        numberOfLines={lines}
      >
        {value ?? empty}
      </Text>
      {detail !== undefined && <Text style={styles.detail}>{detail}</Text>}
    </View>
  );
  const content = (
    <>
      {name}
      {shown}
    </>
  );
  const spoken = [label, value ?? empty, detail].filter(Boolean).join(", ");

  return (
    <View style={!first && styles.line}>
      {field ? (
        <View style={[styles.edit, stacked && styles.editStacked]}>
          {name}
          <View style={styles.entry}>
            <View style={styles.field}>{field}</View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("common:form.save")}
              accessibilityState={{ busy: saving }}
              onPress={onSave}
              style={({ pressed }) => [styles.check, pressed && styles.pressed]}
            >
              {saving ? (
                <Ring phase="working" color={colors.onAccent} />
              ) : (
                <PlatformSymbol
                  name="checkmark"
                  size={18}
                  color={colors.onAccent}
                />
              )}
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={styles.row}>
          {onOpen ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={spoken}
              accessibilityHint={t("detail.changes")}
              accessibilityState={{ busy: saving }}
              onPress={onOpen}
              style={({ pressed }) => [
                styles.target,
                pressed && styles.pressed,
              ]}
            >
              <View style={[styles.content, stacked && styles.contentStacked]}>
                {content}
              </View>
              {saving ? (
                <Ring phase="working" color={colors.inkMuted} />
              ) : (
                <PlatformSymbol
                  name="pencil"
                  size={17}
                  color={colors.inkMuted}
                />
              )}
            </Pressable>
          ) : (
            <View accessible accessibilityLabel={spoken} style={styles.target}>
              <View style={[styles.content, stacked && styles.contentStacked]}>
                {content}
              </View>
            </View>
          )}
          {aside}
        </View>
      )}
      {children}
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    line: { borderTopWidth: 1, borderTopColor: colors.border },
    row: { flexDirection: "row", alignItems: "center", gap: 8 },
    target: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minHeight: 48,
      paddingVertical: 6,
    },
    content: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12 },
    contentStacked: {
      flexDirection: "column",
      alignItems: "stretch",
      gap: 2,
    },
    label: { fontSize: 15, lineHeight: 20, color: colors.inkMuted },
    labelBeside: { width: 96 },
    value: { flex: 1 },
    valueText: {
      fontSize: 15,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
      fontVariant: ["tabular-nums"],
    },
    empty: { fontWeight: "400", color: colors.inkMuted },
    detail: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
    edit: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minHeight: 58,
      paddingVertical: 6,
    },
    editStacked: { flexDirection: "column", alignItems: "stretch", gap: 4 },
    entry: { flex: 1, flexDirection: "row", alignItems: "flex-end", gap: 8 },
    field: { flex: 1 },
    check: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.accent,
    },
    pressed: { opacity: 0.5 },
  }),
);

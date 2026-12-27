import { StyleSheet, Switch, Text, View } from "react-native";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { Rows } from "../books/section.tsx";

/** A setting that is on or off, in a card of its own with a line below it. */
export function SwitchSetting({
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
    <View style={styles.setting}>
      <Rows>
        <View style={styles.row}>
          <Text style={styles.name}>{title}</Text>
          <Switch
            accessibilityLabel={title}
            value={value}
            disabled={disabled}
            onValueChange={onChange}
            trackColor={{ true: colors.accent }}
          />
        </View>
      </Rows>
      <Text style={styles.hint}>{hint}</Text>
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    setting: { gap: 8 },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minHeight: 48,
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    name: { flex: 1, fontSize: 15, lineHeight: 20, color: colors.ink },
    hint: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
  }),
);

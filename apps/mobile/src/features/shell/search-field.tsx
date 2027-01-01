import { useState } from "react";
import { StyleSheet, TextInput, type TextInputProps, View } from "react-native";
import { corners } from "../../theme.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { PlatformSymbol } from "./symbol.tsx";

/**
 * The field above a list that searches it. It keeps its own text: written back
 * from state, iOS loses letters while someone types fast.
 */
export function SearchField({
  label,
  autoCapitalize = "none",
  ...input
}: Pick<
  TextInputProps,
  | "onChangeText"
  | "onSubmitEditing"
  | "autoFocus"
  | "autoCapitalize"
  | "defaultValue"
> & { label: string }) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const [focused, setFocused] = useState(false);
  return (
    <View style={[styles.field, focused && styles.focused]}>
      <PlatformSymbol
        name="magnifyingglass"
        size={16}
        color={colors.inkMuted}
      />
      <TextInput
        accessibilityLabel={label}
        placeholder={label}
        placeholderTextColor={colors.inkMuted}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
        clearButtonMode="while-editing"
        returnKeyType="done"
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={styles.input}
        {...input}
      />
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    field: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      minHeight: 44,
      paddingHorizontal: 10,
      borderWidth: 2,
      borderColor: "transparent",
      borderRadius: corners.control,
      backgroundColor: colors.segmentTrack,
    },
    focused: { borderColor: colors.accent },
    input: { flex: 1, paddingVertical: 8, fontSize: 16, color: colors.ink },
  }),
);

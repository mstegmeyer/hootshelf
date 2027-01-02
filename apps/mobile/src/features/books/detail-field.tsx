import type { DetailKind } from "@hootshelf/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, TextInput, View } from "react-native";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { TimeFields } from "../reading/time-fields.tsx";
import { TextButton } from "../shell/form-controls.tsx";

const numberPads: Partial<Record<DetailKind, "number-pad" | "decimal-pad">> = {
  number: "number-pad",
  year: "number-pad",
  position: "decimal-pad",
};

/** The field of an open row, for its `draft`. */
export function DetailField({
  kind,
  label,
  draft,
  autoFocus,
  onType,
  onSubmit,
}: {
  kind: DetailKind;
  label: string;
  draft: string;
  autoFocus: boolean;
  onType: (draft: string) => void;
  onSubmit: () => void;
}) {
  const styles = useThemed(themedStyles);
  const colors = useColors();
  const { t } = useTranslation("books");
  // A name added later takes the cursor, however the row came to be open.
  const [opened] = useState(() => draft.split("\n").length);

  if (kind === "length") {
    return (
      <TimeFields
        label={label}
        value={Number(draft) || null}
        onChange={(ms) => onType(String(ms ?? ""))}
        autoFocus={autoFocus}
        hideLabel
      />
    );
  }

  const input = {
    placeholderTextColor: colors.inkMuted,
    style: styles.input,
    returnKeyType: "done",
    autoFocus,
    onSubmitEditing: onSubmit,
  } as const;

  if (kind === "names" || kind === "isbns") {
    const names = draft.split("\n");
    return (
      <View style={styles.names}>
        {names.map((name, index) => (
          <TextInput
            {...input}
            // biome-ignore lint/suspicious/noArrayIndexKey: the names are only added to, at the end.
            key={index}
            accessibilityLabel={`${label} ${index + 1}`}
            value={name}
            onChangeText={(typed) =>
              onType(
                names
                  .map((other, i) => (i === index ? typed : other))
                  .join("\n"),
              )
            }
            autoFocus={
              index === names.length - 1 && (autoFocus || index >= opened)
            }
            autoCorrect={false}
            {...(kind === "isbns" && {
              keyboardType: "numbers-and-punctuation" as const,
            })}
          />
        ))}
        <View style={styles.add}>
          <TextButton
            label={t("detail.addName")}
            onPress={() => onType(`${draft}\n`)}
          />
        </View>
      </View>
    );
  }

  const multiline = kind === "multiline";
  return (
    <TextInput
      {...input}
      accessibilityLabel={label}
      value={draft}
      onChangeText={onType}
      keyboardType={numberPads[kind] ?? "default"}
      {...(kind === "language" && {
        autoCapitalize: "none" as const,
        autoCorrect: false,
      })}
      {...(multiline && {
        multiline: true,
        returnKeyType: "default" as const,
        onSubmitEditing: undefined,
        style: [styles.input, styles.multiline],
      })}
    />
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    input: {
      minHeight: 44,
      paddingHorizontal: 12,
      borderWidth: 1,
      borderColor: colors.control,
      borderRadius: 10,
      backgroundColor: colors.surface,
      fontSize: 16,
      color: colors.ink,
    },
    multiline: {
      paddingVertical: 10,
      lineHeight: 22,
      maxHeight: 200,
      textAlignVertical: "top",
    },
    names: { gap: 8 },
    add: { alignItems: "flex-start" },
  }),
);

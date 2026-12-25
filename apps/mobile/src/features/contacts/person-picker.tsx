import { fold } from "@hootshelf/core";
import { Image } from "expo-image";
import { SymbolView } from "expo-symbols";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { listContacts } from "../../data/contacts.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { Field } from "../shell/form-controls.tsx";

/** A known person, or the name of a new one, as the queue takes it. */
export type PersonChoice = { id: string } | { name: string };

/** The chosen person's name, or undefined while nobody is chosen. */
export function useChosenName(value: PersonChoice | null) {
  const contacts = useLocalData(listContacts);
  if (!value) return undefined;
  if ("name" in value) return value.name.trim() || undefined;
  return contacts.find((c) => c.id === value.id)?.name;
}

/**
 * One of the known people as pills, or a new name, as the web's person picker.
 * Return turns the typed name into the chosen pill, which opens it again.
 */
export function PersonPicker({
  label,
  value,
  onChange,
}: {
  label: string;
  value: PersonChoice | null;
  onChange: (value: PersonChoice) => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("contacts");
  const contacts = useLocalData(listContacts);
  const [isTyping, setIsTyping] = useState(false);
  const newName = value && "name" in value ? value.name : null;
  const asksName = newName !== null && (isTyping || newName.trim() === "");
  // A new name that someone already has means that person, as on the server.
  const chosen =
    value && !asksName
      ? contacts.find((contact) =>
          "id" in value
            ? contact.id === value.id
            : fold(contact.name) === fold(value.name.trim()),
        )
      : undefined;
  const isNew = newName !== null && !chosen;
  const confirmedName = isNew && !asksName ? newName.trim() : undefined;

  return (
    <View style={styles.picker}>
      <View accessibilityRole="radiogroup" accessibilityLabel={label}>
        <Text style={styles.label}>{label}</Text>
        <View style={styles.pills}>
          {contacts.map((contact) => (
            <PersonPill
              key={contact.id}
              label={contact.name}
              selected={contact.id === chosen?.id}
              onPress={() => {
                setIsTyping(false);
                onChange({ id: contact.id });
              }}
            />
          ))}
          <PersonPill
            label={confirmedName ?? t("picker.newPerson")}
            selected={isNew}
            isNew={confirmedName === undefined}
            onPress={() => {
              setIsTyping(true);
              if (!isNew) onChange({ name: "" });
            }}
          />
        </View>
      </View>
      {asksName && (
        <Field
          label={t("picker.newName")}
          value={newName}
          onChangeText={(name) => {
            setIsTyping(true);
            onChange({ name });
          }}
          onSubmitEditing={() => setIsTyping(false)}
          returnKeyType="done"
          maxLength={100}
          autoComplete="off"
          autoCorrect={false}
          autoFocus={isTyping}
        />
      )}
    </View>
  );
}

function PersonPill({
  label,
  selected,
  isNew = false,
  onPress,
}: {
  label: string;
  selected: boolean;
  isNew?: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const color = selected ? colors.onInk : colors.ink;
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.pill,
        isNew && styles.newPill,
        selected ? styles.selected : pressed && styles.pressed,
      ]}
    >
      {isNew &&
        (process.env.EXPO_OS === "android" ? (
          <SymbolView name={{ android: "add" }} size={14} tintColor={color} />
        ) : (
          <Image source="sf:plus" tintColor={color} style={styles.plus} />
        ))}
      <Text style={[styles.pillLabel, { color }]}>{label}</Text>
    </Pressable>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    picker: { gap: 12 },
    label: {
      marginBottom: 8,
      fontSize: 13,
      lineHeight: 18,
      fontWeight: "600",
      color: colors.ink,
    },
    pills: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    pill: {
      height: 44,
      paddingHorizontal: 16,
      borderWidth: 1,
      borderColor: colors.control,
      borderRadius: 22,
      backgroundColor: colors.surface,
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    newPill: { paddingLeft: 12, borderStyle: "dashed" },
    selected: { borderColor: colors.ink, backgroundColor: colors.ink },
    pressed: { backgroundColor: colors.ground },
    plus: { width: 14, height: 14 },
    pillLabel: { fontSize: 15, fontWeight: "500" },
  }),
);

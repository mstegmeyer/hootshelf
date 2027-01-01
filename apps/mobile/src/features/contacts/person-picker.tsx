import { fold, recentPeople } from "@hootshelf/core";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import { type ContactItem, listContacts } from "../../data/contacts.ts";
import { namesakes } from "../../data/people.ts";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { ChoicePill } from "../shell/choice-pill.tsx";
import type { PersonChoice } from "../shell/picker-handover.ts";
import { usePickSheet } from "../shell/use-pick-sheet.ts";
import { useHeld } from "../sync/held.ts";

export type { PersonChoice };

/** Those to choose from: somebody whose deletion is held is as good as gone. */
export function usePeople() {
  const { has } = useHeld();
  return useLocalData(listContacts).filter(({ id }) => !has(`contact:${id}`));
}

/**
 * What a person is called where one of them has to be chosen: older libraries
 * can have two of one name, who are then told apart by their last loan.
 */
export function useChoiceLabel(contacts: readonly ContactItem[]) {
  const { t } = useTranslation("phone-people");
  const format = useFormat();
  const alike = namesakes(contacts);
  return ({ id, name, lastLoanOn }: ContactItem) => {
    if (!alike.has(id)) return name;
    const last = lastLoanOn
      ? t("before.lastOn", { date: format.day(lastLoanOn) })
      : t("before.never");
    return `${name}, ${last}`;
  };
}

/** The chosen person's name, or undefined while nobody is chosen. */
export function useChosenName(value: PersonChoice | null) {
  const contacts = usePeople();
  if (!value) return undefined;
  if ("name" in value) return value.name.trim() || undefined;
  return contacts.find((c) => c.id === value.id)?.name;
}

/**
 * Those with the latest loans as pills, and a sheet to find anyone else or
 * add a new name.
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
  const contacts = usePeople();
  const labelOf = useChoiceLabel(contacts);
  const pick = usePickSheet();
  // A new name that someone already has means that person, as on the server.
  const chosen =
    value &&
    contacts.find((contact) =>
      "id" in value
        ? contact.id === value.id
        : fold(contact.name) === fold(value.name.trim()),
    );
  const newName = !chosen && value && "name" in value ? value.name : undefined;

  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.pills}>
        {newName !== undefined && (
          <ChoicePill
            role="radio"
            label={newName}
            selected
            onPress={() => {}}
          />
        )}
        {recentPeople(contacts, chosen?.id).map((contact) => (
          <ChoicePill
            key={contact.id}
            role="radio"
            label={labelOf(contact)}
            selected={contact.id === chosen?.id}
            onPress={() => onChange({ id: contact.id })}
          />
        ))}
        <ChoicePill
          label={t(
            contacts.length > 0 ? "picker.someoneElse" : "picker.newPerson",
          )}
          selected={false}
          adds
          onPress={() =>
            pick({
              kind: "person",
              title: label,
              chosenId: chosen?.id,
              onPick: onChange,
            })
          }
        />
      </View>
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    label: {
      marginBottom: 8,
      fontSize: 13,
      lineHeight: 18,
      fontWeight: "600",
      color: colors.ink,
    },
    pills: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  }),
);

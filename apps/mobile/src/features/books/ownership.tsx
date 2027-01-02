import { toIsoDate } from "@hootshelf/core";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import type { copy } from "../../data/schema.ts";
import { themed, useThemed } from "../../use-colors.ts";
import type { PersonChoice } from "../contacts/person-picker.tsx";
import { ChoicePill } from "../shell/choice-pill.tsx";

const ownershipKinds = ["library", "borrowed", "reading-list"] as const;
type OwnershipKind = (typeof ownershipKinds)[number];

export type CopyFormat = NonNullable<(typeof copy.$inferSelect)["format"]>;
export const copyFormats: CopyFormat[] = ["paperback", "hardcover", "other"];

/** Where a book goes when it is added, as the web's ownership. */
export type Ownership = {
  kind: OwnershipKind;
  locationId: string | null;
  /** The new copy's format; null for none. */
  format: CopyFormat | null;
  person: PersonChoice | null;
  /** The day the loan of a borrowed book starts; today when not given. */
  borrowedOn?: string;
  /** The day a borrowed book goes back by, if one was agreed. */
  dueOn?: string | null;
};

/** The ownership as `POST /books` takes it. */
export function ownershipJson(ownership: Ownership) {
  if (ownership.kind === "borrowed" && ownership.person) {
    const person = ownership.person;
    return {
      borrowedFrom: "name" in person ? { name: person.name.trim() } : person,
      // The loan starts on the reader's day, not the server's.
      borrowedOn: ownership.borrowedOn ?? toIsoDate(new Date()),
      ...(ownership.dueOn ? { borrowedDueOn: ownership.dueOn } : {}),
    };
  }
  if (ownership.kind === "reading-list") return { wantToRead: true };
  return {
    copy: { locationId: ownership.locationId, format: ownership.format },
  };
}

/** The copy's format as pills; tapping the chosen one leaves it unspecified. */
export function FormatRow({
  value,
  onChange,
}: {
  value: CopyFormat | null;
  onChange: (value: CopyFormat | null) => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("books");
  return (
    <View style={styles.choice}>
      <Text style={styles.label}>{t("copies.format")}</Text>
      <View style={styles.pills}>
        {copyFormats.map((format) => (
          <ChoicePill
            key={format}
            label={t(`copies.formats.${format}`)}
            selected={format === value}
            onPress={() => onChange(format === value ? null : format)}
          />
        ))}
      </View>
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    choice: { gap: 8 },
    pills: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    label: {
      fontSize: 13,
      lineHeight: 18,
      fontWeight: "600",
      color: colors.ink,
    },
  }),
);

import { toIsoDate } from "@hootshelf/core";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import type { copy } from "../../data/schema.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { type PersonChoice, PersonPicker } from "../contacts/person-picker.tsx";
import { LocationRow } from "../locations/location-row.tsx";
import { ChoicePill } from "../shell/choice-pill.tsx";
import { SegmentedControl } from "../shell/segmented-control.tsx";
import { OptionalDateField } from "../shell/sheet.tsx";

const ownershipKinds = ["library", "borrowed", "reading-list"] as const;
type OwnershipKind = (typeof ownershipKinds)[number];

export type CopyFormat = NonNullable<(typeof copy.$inferSelect)["format"]>;
const copyFormats: CopyFormat[] = ["paperback", "hardcover", "other"];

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

/**
 * "This book is": in our library on a shelf and in a format, borrowed from
 * someone, or only wanted; as the scan board lays it out.
 */
export function OwnershipFields({
  value,
  onChange,
  withFormat = true,
}: {
  value: Ownership;
  onChange: (value: Ownership) => void;
  /** False where the format is asked for elsewhere. */
  withFormat?: boolean;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["books", "loans"]);

  return (
    <View style={styles.fields}>
      <View style={styles.choice}>
        <Text style={styles.label}>{t("add.thisBookIs")}</Text>
        <SegmentedControl
          label={t("add.thisBookIs")}
          value={value.kind}
          options={[
            { value: "library", label: t("add.inLibrary") },
            { value: "borrowed", label: t("add.borrowedShort") },
            { value: "reading-list", label: t("add.readingListShort") },
          ]}
          onChange={(kind) => onChange({ ...value, kind })}
        />
      </View>
      {value.kind === "library" && (
        <>
          <LocationRow
            label={t("add.shelf")}
            noneLabel={t("add.noLocation")}
            allowNew
            value={value.locationId}
            onChange={(locationId) => onChange({ ...value, locationId })}
          />
          {withFormat && (
            <FormatRow
              value={value.format}
              onChange={(format) => onChange({ ...value, format })}
            />
          )}
        </>
      )}
      {value.kind === "borrowed" && (
        <>
          <PersonPicker
            label={t("add.person")}
            value={value.person}
            onChange={(person) => onChange({ ...value, person })}
          />
          <OptionalDateField
            label={t("loans:edit.dueOn")}
            value={value.dueOn ?? null}
            onChange={(dueOn) => onChange({ ...value, dueOn })}
            minimumDate={value.borrowedOn ?? toIsoDate(new Date())}
            noneLabel={t("loans:lend.noDueOn")}
            clearLabel={t("loans:lend.removeDueOn")}
          />
        </>
      )}
      {value.kind === "reading-list" && (
        <View style={styles.hintBox}>
          <Text style={styles.hint}>{t("add.readingListHint")}</Text>
        </View>
      )}
    </View>
  );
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
    fields: { gap: 12 },
    choice: { gap: 8 },
    pills: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    label: {
      fontSize: 13,
      lineHeight: 18,
      fontWeight: "600",
      color: colors.ink,
    },
    hintBox: {
      minHeight: 56,
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 12,
      backgroundColor: colors.sidebar,
      justifyContent: "center",
    },
    hint: { fontSize: 14, lineHeight: 20, color: colors.inkNav },
  }),
);

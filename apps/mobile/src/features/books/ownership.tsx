import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import { listLocations } from "../../data/locations.ts";
import type { copy } from "../../data/schema.ts";
import { toIsoDate } from "../../format.ts";
import { colors } from "../../theme.ts";
import { useLocalData } from "../../use-local-data.ts";
import { type PersonChoice, PersonPicker } from "../contacts/person-picker.tsx";
import { formatPath } from "../locations/path.ts";
import { ChoiceRow } from "../shell/choice-row.tsx";
import { SegmentedControl } from "../shell/segmented-control.tsx";

const ownershipKinds = ["library", "borrowed", "reading-list"] as const;
type OwnershipKind = (typeof ownershipKinds)[number];

export type CopyFormat = NonNullable<(typeof copy.$inferSelect)["format"]>;
const copyFormats: CopyFormat[] = ["paperback", "hardcover", "other"];

/** Where a book goes when it is added, as the web's ownership. */
export type Ownership = {
  kind: OwnershipKind;
  locationId: string | null;
  /** The new copy's format; null for "Not specified". */
  format: CopyFormat | null;
  person: PersonChoice | null;
  /** The day the loan of a borrowed book starts; today when not given. */
  borrowedOn?: string;
};

/** The ownership as `POST /books` takes it. */
export function ownershipJson(ownership: Ownership) {
  if (ownership.kind === "borrowed" && ownership.person) {
    const person = ownership.person;
    return {
      borrowedFrom: "name" in person ? { name: person.name.trim() } : person,
      // The loan starts on the reader's day, not the server's.
      borrowedOn: ownership.borrowedOn ?? toIsoDate(new Date()),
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
}: {
  value: Ownership;
  onChange: (value: Ownership) => void;
}) {
  const { t } = useTranslation("books");
  const locations = useLocalData(listLocations);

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
          <ChoiceRow
            label={t("add.shelf")}
            value={value.locationId}
            choices={[
              { value: null, label: t("add.noLocation") },
              ...locations.map((node) => ({
                value: node.id,
                label: formatPath(node.path),
              })),
            ]}
            onChange={(locationId) => onChange({ ...value, locationId })}
          />
          <FormatRow
            value={value.format}
            onChange={(format) => onChange({ ...value, format })}
          />
        </>
      )}
      {value.kind === "borrowed" && (
        <PersonPicker
          label={t("add.person")}
          value={value.person}
          onChange={(person) => onChange({ ...value, person })}
        />
      )}
      {value.kind === "reading-list" && (
        <View style={styles.hintBox}>
          <Text style={styles.hint}>{t("add.readingListHint")}</Text>
        </View>
      )}
    </View>
  );
}

/** "Format": not specified, or one of the copy formats. */
export function FormatRow({
  value,
  onChange,
}: {
  value: CopyFormat | null;
  onChange: (value: CopyFormat | null) => void;
}) {
  const { t } = useTranslation("books");
  return (
    <ChoiceRow
      label={t("copies.format")}
      value={value}
      choices={[
        { value: null, label: t("copies.unknownFormat") },
        ...copyFormats.map((format) => ({
          value: format,
          label: t(`copies.formats.${format}`),
        })),
      ]}
      onChange={onChange}
    />
  );
}

const styles = StyleSheet.create({
  fields: { gap: 12 },
  choice: { gap: 8 },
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
});

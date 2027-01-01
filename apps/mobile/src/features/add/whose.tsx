import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import { listLocations } from "../../data/locations.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useToday } from "../../use-today.ts";
import type { Ownership } from "../books/ownership.tsx";
import { PersonPicker } from "../contacts/person-picker.tsx";
import { DueDayField } from "../loans/due-day-field.tsx";
import { useLatestPlaces } from "../pick/latest-places.ts";
import { ChoicePill } from "../shell/choice-pill.tsx";
import { SegmentedControl } from "../shell/segmented-control.tsx";
import { usePickSheet } from "../shell/use-pick-sheet.ts";

const placesShown = 3;

/** A place without a name of its own goes by its room's. */
export const placeName = (node: { path: string[] } | undefined) =>
  node?.path.filter(Boolean).at(-1);

/**
 * Whose the book is, and what that needs: where it goes, who it belongs to, or
 * nothing for a wish. `missing` says that somebody still has to be chosen; the
 * caller puts the words for it beside its button.
 */
export function Whose({
  value,
  onChange,
  missing,
  oneMore = false,
  count = 1,
}: {
  value: Ownership;
  onChange: (value: Ownership) => void;
  missing: boolean;
  /** The household has a copy already. */
  oneMore?: boolean;
  /** How many books are asked about at once. */
  count?: number;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["add", "books"]);
  const today = useToday();
  const [hop, setHop] = useState(0);
  const [wasMissing, setWasMissing] = useState(false);
  if (missing !== wasMissing) {
    setWasMissing(missing);
    if (missing) setHop(hop + 1);
  }

  return (
    <View style={styles.whose}>
      <SegmentedControl
        label={t("whose.is", { count })}
        value={value.kind}
        options={[
          {
            value: "library",
            label: t(oneMore ? "whose.more" : "whose.ours", { count }),
          },
          { value: "borrowed", label: t("books:add.borrowedShort") },
          { value: "reading-list", label: t("whose.wishlist") },
        ]}
        onChange={(kind) => onChange({ ...value, kind })}
      />
      {value.kind === "library" && (
        <Places
          value={value.locationId}
          onChange={(locationId) => onChange({ ...value, locationId })}
          count={count}
        />
      )}
      {value.kind === "borrowed" && (
        <>
          <PersonPicker
            label={t("whose.who", { count })}
            value={value.person}
            onChange={(person) => onChange({ ...value, person })}
            hop={hop}
          />
          <DueDayField
            value={value.dueOn ?? null}
            onChange={(dueOn) => onChange({ ...value, dueOn })}
            minimumDate={today}
          />
        </>
      )}
      {value.kind === "reading-list" && (
        <Text style={styles.hint}>{t("whose.wishHint")}</Text>
      )}
    </View>
  );
}

/** The place chosen, the latest as chips, and every other one behind a sheet. */
function Places({
  value,
  onChange,
  count,
}: {
  value: string | null;
  onChange: (value: string | null) => void;
  count: number;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["add", "books"]);
  const places = useLocalData(listLocations);
  const latest = useLatestPlaces();
  const pick = usePickSheet();
  // Chips stay where they are while another one of them is chosen.
  const [first] = useState(value);
  const chips = [...new Set([first, value, ...latest])]
    .flatMap((id) => places.find((place) => place.id === id) ?? [])
    .slice(0, placesShown + 1);

  return (
    <View style={styles.choice}>
      <Text style={styles.label}>{t("whose.where", { count })}</Text>
      <View style={styles.chips} accessibilityRole="radiogroup">
        {chips.map((place) => (
          <ChoicePill
            key={place.id}
            role="radio"
            label={placeName(place) ?? t("whose.without")}
            selected={place.id === value}
            onPress={() => onChange(place.id)}
          />
        ))}
        <ChoicePill
          role="radio"
          label={t("whose.without")}
          selected={value === null}
          onPress={() => onChange(null)}
        />
        <ChoicePill
          label={t("whose.elsewhere")}
          selected={false}
          onPress={() =>
            pick({
              kind: "place",
              title: t("whose.where", { count }),
              value,
              noneLabel: t("whose.without"),
              allowNew: true,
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
    whose: { gap: 12 },
    choice: { gap: 8 },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    label: {
      fontSize: 13,
      lineHeight: 18,
      fontWeight: "600",
      color: colors.ink,
    },
    hint: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
  }),
);

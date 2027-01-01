import { openAtFirst, placeRows, type TreePlace } from "@hootshelf/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, View } from "react-native";
import { Chevron } from "../shell/chevron.tsx";
import { ListRow, NoneFound } from "../shell/list-row.tsx";

/**
 * Places as a tree that folds, or with a search those found and the way to
 * them.
 */
export function PlaceTree({
  places,
  value,
  search,
  unfolded = false,
  onChoose,
  onUnfold,
}: {
  places: readonly (TreePlace & { detail?: string })[];
  value: string | null | undefined;
  search: string;
  /** Whether everything is open at first, not only the way to the chosen one. */
  unfolded?: boolean;
  onChoose: (id: string) => void;
  /** Told the place whose contents were shown last, or null once it is shut. */
  onUnfold?: (id: string | null) => void;
}) {
  const { t } = useTranslation("locations");
  const [open, setOpen] = useState(() =>
    unfolded ? new Set(places.map(({ id }) => id)) : openAtFirst(places, value),
  );
  const toggle = (id: string) => {
    const next = new Set(open);
    const opens = !next.delete(id);
    if (opens) next.add(id);
    setOpen(next);
    onUnfold?.(opens ? id : null);
  };

  const rows = placeRows(places, open, search);
  if (search.trim() !== "" && rows.length === 0) {
    return <NoneFound>{t("noneFound")}</NoneFound>;
  }
  return rows.map((row, index) => {
    const { id, name, detail } = row.place;
    return (
      <ListRow
        key={id}
        label={name}
        detail={detail}
        selected={id === value}
        depth={row.depth}
        strong={row.depth === 0}
        muted={row.onTheWay}
        line={row.depth === 0 && index > 0 ? "above" : "none"}
        onPress={() => onChoose(id)}
        aside={
          row.folds ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t(row.open ? "hideInside" : "showInside", {
                name,
              })}
              accessibilityState={{ expanded: row.open }}
              onPress={() => toggle(id)}
              style={styles.fold}
            >
              <Chevron direction={row.open ? "down" : "right"} />
            </Pressable>
          ) : (
            search.trim() === "" && <NoFold />
          )
        }
      />
    );
  });
}

/** The room of the arrow in a row without one, so that the counts line up. */
export const NoFold = () => <View style={styles.fold} />;

const styles = StyleSheet.create({
  fold: { width: 44, alignItems: "center", justifyContent: "center" },
});

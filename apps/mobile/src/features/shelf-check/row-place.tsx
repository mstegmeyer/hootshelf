import { useTranslation } from "react-i18next";
import {
  type StyleProp,
  StyleSheet,
  Text,
  type TextProps,
  type TextStyle,
} from "react-native";
import type { CheckRow, OpenCheck } from "../../data/shelf-check.ts";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { StatusLine } from "../books/status-line.tsx";
import { formatPath } from "../locations/path.ts";

type Places = Pick<OpenCheck, "places" | "scope">;

/** A place by its name; one inside the checked place without that. */
export function usePlaceName({ places, scope }: Places) {
  const { t } = useTranslation("books");
  const [root] = scope;
  return (locationId: string | null) => {
    const place = places.find(({ id }) => id === locationId);
    if (!place || !root) return t("copies.noLocation");
    if (place === root) return place.name;
    return formatPath(
      scope.includes(place) ? place.path.slice(root.path.length) : place.path,
    );
  };
}

/** Whom a row's book is lent to or borrowed from, or else where it belongs. */
export function RowPlace({
  check,
  row,
  style,
  ...text
}: Pick<TextProps, "numberOfLines" | "maxFontSizeMultiplier"> & {
  check: Places;
  row: CheckRow;
  style: StyleProp<TextStyle>;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["books", "shelf-check"]);
  const format = useFormat();
  const placeName = usePlaceName(check);
  const { book, copy } = row;
  if (!book) return null;
  if (copy?.lentTo) {
    const loan = {
      name: copy.lentTo.contactName,
      date: format.day(copy.lentTo.startedOn),
    };
    return (
      <StatusLine
        {...text}
        icon="lent"
        label={t("copies.lentTo", loan)}
        color={styles.lent.color}
        style={[style, styles.lent]}
      >
        {t("copies.since", loan)}
      </StatusLine>
    );
  }
  if (copy?.locationId) {
    return (
      <StatusLine {...text} icon="location" style={style}>
        {placeName(copy.locationId)}
      </StatusLine>
    );
  }
  return (
    <Text {...text} style={style}>
      {copy
        ? t("copies.noLocation")
        : book.borrowedFrom
          ? t("duplicate.borrowedFrom", {
              name: book.borrowedFrom.contactName,
              date: format.day(book.borrowedFrom.startedOn),
            })
          : t("shelf-check:noCopy")}
    </Text>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({ lent: { fontWeight: "500", color: colors.lent } }),
);

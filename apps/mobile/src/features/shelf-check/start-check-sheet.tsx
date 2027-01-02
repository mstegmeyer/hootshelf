import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Switch, Text, View } from "react-native";
import { listLocations, withDescendants } from "../../data/locations.ts";
import { previewCheck, startCheck } from "../../data/shelf-check.ts";
import { localDb } from "../../local-db.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { PrimaryButton, TextButton } from "../shell/form-controls.tsx";
import { SheetContent } from "../shell/sheet.tsx";
import { ShelfDrawing } from "./shelf-drawing.tsx";

/** Starts the check of a place and goes on to its scanner. */
export function StartCheckSheet() {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { id, inside: atFirst } = useLocalSearchParams<{
    id: string;
    /** "no" to begin without the places inside it. */
    inside?: string;
  }>();
  const { t } = useTranslation(["shelf-check", "library", "common"]);
  const [inside, setInside] = useState(atFirst !== "no");
  const locations = useLocalData(listLocations);
  const { total, lent } = useLocalData((db) => previewCheck(db, id, inside));
  const place = locations.find((location) => location.id === id);
  if (!place) return null;

  const idsInside = withDescendants(locations, id);
  const namesInside = locations
    .filter((location) => location !== place && idsInside.includes(location.id))
    .map(({ name }) => name)
    .join(", ");
  const start = () => {
    startCheck(localDb, { locationId: id, inside }, Date.now());
    router.replace({ pathname: "/shelf-scan", params: { id } });
  };

  return (
    <SheetContent
      title={t("title", { name: place.name })}
      subtitle={[
        total > 0 ? t("expected", { count: total }) : t("expectedNone"),
        lent > 0 && t("library:lentOut", { count: lent }),
      ]
        .filter(Boolean)
        .join(" · ")}
      footer={
        <>
          <PrimaryButton label={t("start")} onPress={start} />
          <TextButton
            label={t("common:form.cancel")}
            onPress={() => router.back()}
          />
        </>
      }
    >
      <ShelfDrawing label={t("drawing")} />
      {namesInside !== "" && (
        <View style={styles.inside}>
          <View style={styles.insideText}>
            <Text style={styles.insideLabel}>{t("inside")}</Text>
            <Text style={styles.insideNames} numberOfLines={1}>
              {namesInside}
            </Text>
          </View>
          <Switch
            accessibilityLabel={t("inside")}
            accessibilityHint={namesInside}
            value={inside}
            onValueChange={setInside}
            trackColor={{ true: colors.accent }}
          />
        </View>
      )}
    </SheetContent>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    inside: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minHeight: 56,
      paddingVertical: 8,
      paddingHorizontal: 14,
      borderRadius: 12,
      backgroundColor: colors.raised,
    },
    insideText: { flex: 1 },
    insideLabel: { fontSize: 15, lineHeight: 20, color: colors.ink },
    insideNames: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  }),
);

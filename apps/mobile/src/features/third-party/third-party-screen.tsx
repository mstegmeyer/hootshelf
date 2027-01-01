import { router, Stack } from "expo-router";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { themed, useThemed } from "../../use-colors.ts";
import { Rows, rowStylesThemed } from "../books/section.tsx";
import { Chevron } from "../shell/chevron.tsx";
import { readableColumn } from "../shell/layout.ts";
import { PageScroll } from "../shell/page-scroll.tsx";
import { software } from "./software.ts";

/** What the app contains that others made. A row opens its licence. */
export function ThirdPartyScreen() {
  const styles = useThemed(themedStyles);
  const rowStyles = useThemed(rowStylesThemed);
  const { t } = useTranslation(["third-party", "settings"]);
  const all = useMemo(software, []);

  return (
    <>
      <Stack.Screen options={{ title: t("settings:pages.openSource.title") }} />
      <PageScroll contentContainerStyle={styles.content}>
        <Text style={styles.intro}>{t("intro")}</Text>
        <Rows>
          {all.map(({ name, license, closed }, index) => {
            const detail = closed ? t("notOpenSource") : license;
            return (
              <Pressable
                key={`${name} ${license}`}
                accessibilityRole="button"
                accessibilityLabel={`${name}, ${detail}`}
                onPress={() =>
                  router.push({
                    pathname: "/you/license",
                    params: { name, license },
                  })
                }
                style={({ pressed }) => [
                  rowStyles.row,
                  styles.row,
                  index > 0 && rowStyles.rowLine,
                  pressed && styles.pressed,
                ]}
              >
                <View style={rowStyles.rowBeside}>
                  <Text style={rowStyles.rowTitle}>{name}</Text>
                  <Text style={rowStyles.rowDetail}>{detail}</Text>
                </View>
                <Chevron direction="right" />
              </Pressable>
            );
          })}
        </Rows>
      </PageScroll>
    </>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: { ...readableColumn, padding: 16, gap: 16 },
    intro: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    row: { flexWrap: "nowrap", columnGap: 12 },
    pressed: { opacity: 0.5 },
  }),
);

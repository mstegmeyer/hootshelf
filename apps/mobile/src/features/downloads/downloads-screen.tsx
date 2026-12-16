import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import {
  allowMobileData,
  listDownloads,
  mobileDataAllowed,
} from "../../data/downloads.ts";
import { useFormat } from "../../format.ts";
import { localDb } from "../../local-db.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { NoneBox, Rows, Section } from "../books/section.tsx";
import { RowButton, TextButton } from "../shell/form-controls.tsx";
import { readableColumn } from "../shell/layout.ts";
import { removeAllDownloads, removeDownload } from "./files.ts";

/** The e-book files and audiobooks on this device, and whether books may download over mobile data. */
export function DownloadsScreen() {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["downloads", "books", "audiobooks", "common"]);
  const format = useFormat();
  const mobileData = useLocalData(mobileDataAllowed);
  const { items, totalSize } = useLocalData(listDownloads);

  const askToRemoveAll = () =>
    Alert.alert(t("removeAllTitle"), t("removeAllText"), [
      { text: t("common:form.cancel"), style: "cancel" },
      {
        text: t("removeAllSubmit"),
        style: "destructive",
        onPress: removeAllDownloads,
      },
    ]);

  return (
    <>
      <Stack.Screen options={{ title: t("title") }} />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
      >
        <Text style={styles.subtitle}>{t("intro")}</Text>
        <View style={styles.setting}>
          <Rows>
            <View style={styles.switchRow}>
              <Text style={styles.name}>{t("mobileData")}</Text>
              <Switch
                accessibilityLabel={t("mobileData")}
                value={mobileData}
                onValueChange={(value) => allowMobileData(localDb, value)}
                trackColor={{ true: colors.accent }}
              />
            </View>
          </Rows>
          <Text style={styles.subtitle}>{t("mobileDataHint")}</Text>
        </View>
        <Section
          title={t("files")}
          aside={
            <TextButton
              label={t("removeAll")}
              danger
              disabled={items.length === 0}
              onPress={askToRemoveAll}
            />
          }
        >
          {items.length === 0 ? (
            <NoneBox text={t("empty")} />
          ) : (
            <>
              <Rows>
                {items.map((item, index) => (
                  <View
                    key={item.fileId}
                    style={[styles.row, index > 0 && styles.line]}
                  >
                    <View style={styles.text}>
                      <Text style={styles.title} numberOfLines={1}>
                        {item.title}
                      </Text>
                      <Text style={styles.subtitle}>
                        {item.format === "audio"
                          ? t("audiobooks:downloads.row", {
                              size: format.fileSize(item.size),
                            })
                          : t("books:ebook.file", {
                              format: item.format.toUpperCase(),
                              size: format.fileSize(item.size),
                            })}
                      </Text>
                    </View>
                    <RowButton
                      label={t("removeOne")}
                      accessibilityLabel={t("removeOneLabel", {
                        title: item.title,
                      })}
                      onPress={() => removeDownload(item.fileId)}
                    />
                  </View>
                ))}
              </Rows>
              <Text style={styles.subtitle}>
                {t("total", { size: format.fileSize(totalSize) })}
              </Text>
            </>
          )}
        </Section>
      </ScrollView>
    </>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: { ...readableColumn, padding: 16, paddingBottom: 32, gap: 16 },
    subtitle: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    setting: { gap: 8 },
    switchRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    line: { borderTopWidth: 1, borderTopColor: colors.border },
    text: { flex: 1, gap: 2 },
    title: { fontSize: 15, lineHeight: 20, color: colors.ink },
    name: { flex: 1, fontSize: 15, lineHeight: 20, color: colors.ink },
  }),
);

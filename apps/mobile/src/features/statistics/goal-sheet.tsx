import { maxGoalBooks, maxGoalPages, toIsoDate } from "@hootshelf/core";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text } from "react-native";
import { removeReadingGoal, setReadingGoal } from "../../data/queue.ts";
import { statistics } from "../../data/statistics.ts";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useSession } from "../session/session.ts";
import { Field, PrimaryButton } from "../shell/form-controls.tsx";
import { RefusalText, SheetContent } from "../shell/sheet.tsx";
import { saveChange } from "../sync/save-change.ts";

function parsePositiveInt(raw: string): number | null | "invalid" {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!/^\d+$/.test(trimmed)) return "invalid";
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value < 1) return "invalid";
  return value;
}

export function GoalSheet() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["statistics", "common"]);
  const format = useFormat();
  const params = useLocalSearchParams<{ year: string }>();
  const year = Number(params.year);
  const validYear = Number.isInteger(year) && year >= 0 && year <= 9999;
  const userId = useSession().user?.id ?? "";
  const todayIso = toIsoDate(new Date());
  const current = useLocalData((db) =>
    validYear && userId
      ? (statistics(db, userId, year, todayIso)?.goal ?? null)
      : null,
  );

  const [booksRaw, setBooksRaw] = useState(() =>
    current?.books ? String(current.books.target) : "",
  );
  const [pagesRaw, setPagesRaw] = useState(() =>
    current?.pages ? String(current.pages.target) : "",
  );
  const [error, setError] = useState<string | null>(null);

  if (!validYear) return null;

  const save = () => {
    const books = parsePositiveInt(booksRaw);
    const pages = parsePositiveInt(pagesRaw);
    if (books === "invalid" || pages === "invalid") {
      setError(t("goal.invalidNumber"));
      return;
    }
    if (books === null && pages === null) {
      setError(t("goal.needTarget"));
      return;
    }
    if (books !== null && books > maxGoalBooks) {
      setError(t("goal.tooManyBooks", { max: format.number(maxGoalBooks) }));
      return;
    }
    if (pages !== null && pages > maxGoalPages) {
      setError(t("goal.tooManyPages", { max: format.number(maxGoalPages) }));
      return;
    }
    const refused = saveChange((db, actor) =>
      setReadingGoal(db, actor, { year, books, pages }),
    );
    if (refused) setError(t("goal.invalidNumber"));
    else router.back();
  };

  const remove = () => {
    const refused = saveChange((db, actor) =>
      removeReadingGoal(db, actor, { year }),
    );
    if (refused) setError(t("goal.invalidNumber"));
    else router.back();
  };

  return (
    <SheetContent
      title={t("goal.dialogTitle", { year })}
      footer={
        <>
          <RefusalText message={error} />
          <PrimaryButton label={t("common:form.save")} onPress={save} />
          {current && (
            <Pressable
              accessibilityRole="button"
              onPress={remove}
              style={({ pressed }) => [
                styles.removeButton,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.removeLabel}>{t("goal.remove")}</Text>
            </Pressable>
          )}
        </>
      }
    >
      <Text style={styles.hint}>{t("goal.dialogHint")}</Text>
      <Field
        label={t("goal.booksLabel")}
        placeholder={t("goal.booksPlaceholder")}
        keyboardType="number-pad"
        value={booksRaw}
        onChangeText={(value) => {
          setBooksRaw(value);
          setError(null);
        }}
        autoFocus
      />
      <Field
        label={t("goal.pagesLabel")}
        placeholder={t("goal.pagesPlaceholder")}
        keyboardType="number-pad"
        value={pagesRaw}
        onChangeText={(value) => {
          setPagesRaw(value);
          setError(null);
        }}
      />
    </SheetContent>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    hint: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    removeButton: {
      alignItems: "center",
      justifyContent: "center",
      paddingVertical: 10,
    },
    removeLabel: {
      fontSize: 15,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.danger,
    },
    pressed: { opacity: 0.7 },
  }),
);

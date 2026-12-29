import { randomUUID } from "expo-crypto";
import { useKeepAwake } from "expo-keep-awake";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  getCheck,
  type OpenCheck,
  recordScan,
} from "../../data/shelf-check.ts";
import { isOpen } from "../../data/shelf-check-rules.ts";
import { dataChanged } from "../../data/version.ts";
import { localDb } from "../../local-db.ts";
import { darkColors } from "../../theme.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { BookCover } from "../books/book-cover.tsx";
import {
  CameraProblem,
  isBookBarcode,
  ScannerCamera,
  ScannerHeader,
  useScanner,
} from "../scan/scanner.tsx";
import { useSession } from "../session/session.ts";
import { announceNow, useAnnounce } from "../shell/announce.tsx";
import { largeTextScale, readableColumn } from "../shell/layout.ts";
import { useCardSides } from "../shell/side-space.tsx";
import { PlatformSymbol, type SymbolName } from "../shell/symbol.tsx";
import { titleFont } from "../shell/title-font.ts";
import { refresh } from "../sync/refresh.ts";
import { BarButton, barTextScale } from "./bar-button.tsx";
import { BlankCover } from "./blank-cover.tsx";
import { RowPlace } from "./row-place.tsx";
import { signal } from "./signal.ts";

type Answer = NonNullable<OpenCheck["answer"]>;

const signDuration = 1000;

/**
 * Scans the books of a place one after another. Every scan is stored at once
 * and answered by a sound, the frame and the card; there is nothing to press.
 */
export function ShelfScanScreen() {
  const styles = useThemed(themedStyles);
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation(["shelf-check", "scan"]);
  const insets = useSafeAreaInsets();
  const cardSides = useCardSides(16);
  const { user } = useSession();
  const scanner = useScanner();
  const [check, setCheck] = useState(() => getCheck(localDb, id));
  const [answer, setAnswer] = useState<Answer>();
  const [signed, setSigned] = useState<Answer>();
  const [notIsbn, setNotIsbn] = useState(false);
  const statusText = useStatusText();
  const looks = useLooks();
  useKeepAwake();
  useAnnounce(notIsbn && t("scan:notIsbn"));

  // The scans are stored without telling the other screens.
  useEffect(
    () => () => {
      dataChanged();
      refresh();
    },
    [],
  );
  useEffect(() => {
    if (!signed) return;
    const timer = setTimeout(() => setSigned(undefined), signDuration);
    return () => clearTimeout(timer);
  }, [signed]);
  useEffect(() => {
    if (!notIsbn) return;
    const timer = setTimeout(() => setNotIsbn(false), 2000);
    return () => clearTimeout(timer);
  }, [notIsbn]);

  const onCode = (code: string) => {
    if (!isBookBarcode(code)) {
      setNotIsbn(true);
      return;
    }
    const actor = { userId: user?.id ?? "", newId: randomUUID };
    const next = recordScan(localDb, actor, id, code);
    // Someone deleted the place meanwhile.
    if (!next?.answer) {
      router.back();
      return;
    }
    const found = next.answer;
    signal(found.kind === "here" || found.kind === "again" ? "fits" : "aside");
    announceNow(
      `${statusText(found)}. ${found.row.book?.title ?? t("scan:offline.isbn", { isbn: code })}`,
    );
    setNotIsbn(false);
    setCheck(next);
    setAnswer(found);
    setSigned(found);
  };

  if (!check) return null;

  const { camera } = scanner;
  const look = signed && looks[signed.kind];
  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <ScannerCamera scanner={scanner} onCode={onCode} />
      <ScannerHeader scanner={scanner} title={check.name} />
      <View style={styles.middle}>
        {camera === "running" && (
          <View>
            <View
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={[
                styles.frame,
                look && { borderWidth: 5, borderColor: look.sign },
              ]}
            >
              {signed && look ? (
                <View style={[styles.sign, { backgroundColor: look.sign }]}>
                  <Sign answer={signed} size={40} color={darkColors.scanner} />
                </View>
              ) : (
                <View style={styles.line} />
              )}
            </View>
            {(!answer || notIsbn) && (
              <Text style={styles.hint}>
                {notIsbn ? t("scan:notIsbn") : t("scan:hint")}
              </Text>
            )}
          </View>
        )}
      </View>
      <View
        style={[
          styles.sheet,
          { paddingBottom: Math.max(insets.bottom, 16) },
          cardSides,
        ]}
      >
        {camera === "denied" || camera === "unavailable" ? (
          <>
            <CameraProblem scanner={scanner} />
            <Text style={styles.noBarcode}>{t("noBarcode")}</Text>
          </>
        ) : (
          <AnswerCard check={check} answer={answer} />
        )}
        <Progress check={check} />
      </View>
    </View>
  );
}

function useStatusText() {
  const { t } = useTranslation("shelf-check");
  return ({ kind, number, count }: Answer) =>
    ({
      here: t("belongsHere"),
      again: t("again"),
      another: t("copies", { number, count }),
      elsewhere: t("elsewhere"),
      unknown: t("unknown"),
    })[kind];
}

/** The colours of each answer; `sign` is the one over the camera's picture. */
function useLooks(): Record<
  Answer["kind"],
  { card: string; text: string; onText: string; sign: string }
> {
  const colors = useColors();
  const aside = {
    card: colors.lentTint,
    text: colors.lent,
    onText: colors.lentTint,
    sign: darkColors.lent,
  };
  return {
    here: {
      card: colors.accentTint,
      text: colors.accent,
      onText: colors.onAccent,
      sign: colors.scanHighlight,
    },
    again: {
      card: colors.sidebar,
      text: colors.inkMuted,
      onText: colors.sidebar,
      sign: colors.onDarkMuted,
    },
    another: aside,
    elsewhere: aside,
    unknown: {
      card: colors.chip,
      text: colors.ink,
      onText: colors.onInk,
      sign: colors.white,
    },
  };
}

const symbols: Record<Exclude<Answer["kind"], "another">, SymbolName> = {
  here: "checkmark",
  again: "checkmark",
  elsewhere: "mappin",
  unknown: "plus",
};

function Sign({
  answer: { kind, number },
  size,
  color,
}: {
  answer: Answer;
  size: number;
  color: string;
}) {
  if (kind !== "another") {
    return (
      <PlatformSymbol name={symbols[kind]} size={size} color={color} contain />
    );
  }
  return (
    <Text
      allowFontScaling={false}
      style={{ fontSize: size * 1.2, fontWeight: "700", color }}
    >
      {number}
    </Text>
  );
}

/** What the last scan found, as high as its longest answer. */
function AnswerCard({
  check,
  answer,
}: {
  check: OpenCheck;
  answer: Answer | undefined;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["shelf-check", "scan"]);
  const statusText = useStatusText();
  const looks = useLooks();
  const scale = Math.min(useWindowDimensions().fontScale, barTextScale);
  const large = scale > largeTextScale;
  // At large text the status takes two lines, and the cover gives way.
  const height = 36 + (large ? 110 : 88) * Math.max(scale, 1);

  if (!answer) {
    return (
      <View style={[styles.card, styles.idle, { height }]}>
        <Text
          maxFontSizeMultiplier={barTextScale}
          style={[styles.noBarcode, styles.idleText]}
        >
          {t("noBarcode")}
        </Text>
      </View>
    );
  }
  const { row } = answer;
  const look = looks[answer.kind];
  return (
    <View style={[styles.card, { height, backgroundColor: look.card }]}>
      {!large &&
        (row.book ? (
          <BookCover {...row.book} size="small" width={56} />
        ) : (
          <BlankCover width={56} />
        ))}
      <View style={styles.cardText}>
        <View style={styles.status}>
          <View style={[styles.dot, { backgroundColor: look.text }]}>
            <Sign answer={answer} size={14} color={look.onText} />
          </View>
          <Text
            maxFontSizeMultiplier={barTextScale}
            style={[styles.statusText, { color: look.text }]}
          >
            {statusText(answer)}
          </Text>
        </View>
        {row.book ? (
          <Text
            maxFontSizeMultiplier={barTextScale}
            numberOfLines={2}
            style={styles.bookTitle}
          >
            {row.book.title}
          </Text>
        ) : (
          <Text
            maxFontSizeMultiplier={barTextScale}
            numberOfLines={1}
            adjustsFontSizeToFit
            style={styles.bookTitle}
          >
            {t("scan:offline.isbn", { isbn: row.isbn13 })}
          </Text>
        )}
        <RowPlace
          check={check}
          row={row}
          numberOfLines={1}
          maxFontSizeMultiplier={barTextScale}
          style={styles.place}
        />
      </View>
    </View>
  );
}

/** How many books were found, what is to be put aside, and the way to the list. */
function Progress({ check }: { check: OpenCheck }) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("shelf-check");
  const large = useWindowDimensions().fontScale > largeTextScale;
  const open = (group: string) =>
    check.rows.filter((row) => row.group === group && isOpen(row)).length;
  const elsewhere = open("elsewhere");
  const unknown = open("unknown");
  return (
    <View style={[styles.progress, large && styles.progressStacked]}>
      <View style={[styles.numbers, large && styles.numbersBeside]}>
        <Text
          maxFontSizeMultiplier={barTextScale}
          style={check.total > 0 ? styles.count : styles.noBarcode}
        >
          {check.total > 0
            ? t("progress", { found: check.found, total: check.total })
            : t("expectedNone")}
        </Text>
        <View style={styles.asides}>
          {elsewhere > 0 && (
            <Aside
              icon="mappin"
              count={elsewhere}
              label={t("elsewhereCount", { count: elsewhere })}
              color={colors.lent}
            />
          )}
          {unknown > 0 && (
            <Aside
              icon="plus"
              count={unknown}
              label={t("unknownCount", { count: unknown })}
              color={colors.ink}
            />
          )}
        </View>
      </View>
      <BarButton
        label={t("list")}
        onPress={() =>
          router.dismissTo({
            pathname: "/shelf-check",
            params: { id: check.scope[0]?.id },
          })
        }
      />
    </View>
  );
}

function Aside({
  icon,
  count,
  label,
  color,
}: {
  icon: SymbolName;
  count: number;
  label: string;
  color: string;
}) {
  const styles = useThemed(themedStyles);
  return (
    <View accessible accessibilityLabel={label} style={styles.aside}>
      <PlatformSymbol name={icon} size={13} color={color} contain />
      <Text
        maxFontSizeMultiplier={barTextScale}
        style={[styles.asideCount, { color }]}
      >
        {count}
      </Text>
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.scanner },
    // Clipped when the sheet leaves it little room.
    middle: {
      flex: 1,
      minHeight: 0,
      overflow: "hidden",
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 16,
    },
    frame: {
      width: 290,
      maxWidth: "100%",
      height: 150,
      borderWidth: 2,
      borderColor: colors.white,
      borderRadius: 16,
      alignItems: "center",
      justifyContent: "center",
    },
    line: {
      alignSelf: "stretch",
      height: 2,
      marginHorizontal: 16,
      borderRadius: 1,
      backgroundColor: colors.scanHighlight,
    },
    sign: {
      width: 84,
      height: 84,
      borderRadius: 42,
      alignItems: "center",
      justifyContent: "center",
    },
    // Out of the layout, so that the frame stays where it is without it.
    hint: {
      position: "absolute",
      top: 166,
      alignSelf: "center",
      width: 250,
      textAlign: "center",
      fontSize: 14,
      lineHeight: 20,
      color: colors.onDarkMuted,
    },
    sheet: {
      ...readableColumn,
      paddingTop: 16,
      gap: 14,
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      backgroundColor: colors.surface,
    },
    card: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
      padding: 14,
      borderRadius: 14,
      overflow: "hidden",
    },
    idle: {
      justifyContent: "center",
      paddingHorizontal: 28,
      backgroundColor: colors.sidebar,
    },
    idleText: { flexShrink: 1 },
    noBarcode: {
      fontSize: 14,
      lineHeight: 20,
      textAlign: "center",
      color: colors.inkMuted,
    },
    cardText: { flex: 1 },
    status: { flexDirection: "row", alignItems: "center", gap: 8 },
    dot: {
      width: 24,
      height: 24,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
    },
    statusText: {
      flexShrink: 1,
      fontSize: 17,
      lineHeight: 22,
      fontWeight: "700",
    },
    bookTitle: {
      marginTop: 6,
      ...titleFont,
      fontSize: 18,
      lineHeight: 23,
      color: colors.ink,
    },
    place: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    progress: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    progressStacked: { flexDirection: "column", alignItems: "stretch" },
    numbers: { flexShrink: 1 },
    numbersBeside: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      justifyContent: "space-between",
      columnGap: 12,
    },
    count: {
      fontSize: 28,
      lineHeight: 34,
      fontWeight: "700",
      fontVariant: ["tabular-nums"],
      color: colors.ink,
    },
    // As high without a number, so that the first one moves nothing.
    asides: { minHeight: 18, flexDirection: "row", gap: 12 },
    aside: { flexDirection: "row", alignItems: "center", gap: 3 },
    asideCount: {
      fontSize: 14,
      lineHeight: 18,
      fontWeight: "700",
      fontVariant: ["tabular-nums"],
    },
  }),
);

import { normalizeIsbn } from "@hootshelf/core";
import { useMutation } from "@tanstack/react-query";
import { ImpactFeedbackStyle, impactAsync } from "expo-haptics";
import { router } from "expo-router";
import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { bookIdForIsbn, toAddCount } from "../../data/to-add.ts";
import { localDb } from "../../local-db.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { lookupIsbn, useAddBook } from "../books/add-book-flow.ts";
import {
  reportAdded,
  reportMessage,
  startSession,
  useAdded,
} from "../books/added.ts";
import { errorCode, Unreachable, useErrorMessage } from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { AlertText, useAnnounce } from "../shell/announce.tsx";
import { SecondaryButton, TextButton } from "../shell/form-controls.tsx";
import { readableColumn } from "../shell/layout.ts";
import { Problem } from "../shell/problem.tsx";
import { refresh, useServerReachable } from "../sync/refresh.ts";
import { FoundCard } from "./found-card.tsx";
import { KeepForLater, KnownOffline } from "./offline-isbn.tsx";
import {
  CameraProblem,
  isBookBarcode,
  ScannerCamera,
  ScannerHeader,
  useScanner,
} from "./scanner.tsx";

/** What a barcode read without the server found in the phone's copy. */
type OfflineScan = {
  /** Null when the barcode is not a valid ISBN. */
  isbn13: string | null;
  bookId: string | null;
  /** The server was expected to answer but did not. */
  unreachable: boolean;
};

/**
 * Adds books one after another by their barcodes, as the scan board and the
 * web's scan screen. While the server cannot be reached, a book the phone's
 * copy knows is shown, and an unknown one goes on the "To add" list.
 */
export function ScanScreen() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["scan", "books", "common"]);
  const insets = useSafeAreaInsets();
  const reachable = useServerReachable();
  const errorMessage = useErrorMessage();
  const { count, message } = useAdded();
  const waiting = useLocalData(toAddCount);
  const scanner = useScanner();
  const { camera } = scanner;
  const [notIsbn, setNotIsbn] = useState(false);
  const [genreId, setGenreId] = useState<string | null>(null);
  const [offline, setOffline] = useState<OfflineScan>();

  const flow = useAddBook({
    onAdded: (added) => {
      reportAdded(added);
      lookup.reset();
    },
  });

  const showOffline = (code: string, unreachable: boolean) => {
    const isbn13 = normalizeIsbn(code);
    setOffline({
      isbn13,
      bookId: isbn13 && bookIdForIsbn(localDb, isbn13),
      unreachable,
    });
  };

  const lookup = useMutation({
    mutationFn: lookupIsbn,
    onSuccess: (found) => {
      setGenreId(found.genreId);
      flow.prefillFormat(found);
    },
    onError: (error, code) => {
      // Scanning goes on without the server.
      if (error instanceof Unreachable) {
        lookup.reset();
        showOffline(code, true);
      }
    },
  });

  useEffect(() => {
    startSession();
    // The scanner looks books up only while the server answers, so it asks
    // whether it does.
    refresh();
  }, []);

  useAnnounce(camera === "running" && notIsbn && t("notIsbn"));

  useEffect(() => {
    if (!notIsbn) return;
    const timer = setTimeout(() => setNotIsbn(false), 2000);
    return () => clearTimeout(timer);
  }, [notIsbn]);

  const showing =
    lookup.isPending ||
    lookup.data !== undefined ||
    (offline?.isbn13 != null && offline.bookId === null);

  const onCode = (code: string) => {
    impactAsync(ImpactFeedbackStyle.Medium);
    if (showing) return;
    if (!isBookBarcode(code)) {
      setNotIsbn(true);
      return;
    }
    reportMessage(undefined);
    setOffline(undefined);
    lookup.reset();
    if (reachable) lookup.mutate(code);
    else showOffline(code, false);
  };

  const addWithoutScanningLink = (
    <TextButton
      label={t("withoutScanning")}
      disabled={!reachable}
      onPress={() => router.push("/add-book")}
    />
  );
  const addWithoutScanning = (
    <View style={styles.withoutScanning}>
      {addWithoutScanningLink}
      <Text style={styles.secondary}>{t("withoutScanningHint")}</Text>
    </View>
  );
  const addWithoutScanningWithHint = (
    <>
      {addWithoutScanning}
      {!reachable && <NeedsServerHint />}
    </>
  );
  const waitingLine = reachable && waiting > 0 && (
    <View style={styles.waiting}>
      <Text style={[styles.muted, styles.waitingText]}>
        {t("toAdd.waiting", { count: waiting })}
      </Text>
      <TextButton
        label={t("toAdd.show")}
        onPress={() => router.push("/to-add")}
      />
    </View>
  );
  const code = errorCode(lookup.error);

  let sheet: ReactNode;
  if (lookup.data) {
    sheet = (
      <FoundCard
        key={`${lookup.data.isbn13 ?? ""}:${lookup.data.title}:${lookup.data.matches.map((m) => m.book.id).join(",")}`}
        candidate={lookup.data}
        flow={flow}
        genreId={genreId}
        onGenreChange={setGenreId}
        addLabel={t("addNext")}
      >
        <TextButton label={t("notThis")} onPress={() => lookup.reset()} />
        {addWithoutScanningLink}
      </FoundCard>
    );
  } else if (offline?.isbn13) {
    sheet = (
      <>
        {offline.unreachable && (
          <AlertText style={styles.text}>
            {t("common:errors.network")}
          </AlertText>
        )}
        {offline.bookId ? (
          <KnownOffline bookId={offline.bookId} />
        ) : (
          <KeepForLater
            isbn13={offline.isbn13}
            flow={flow}
            keepLabel={t("offline.keep")}
            onDone={() => setOffline(undefined)}
          >
            <TextButton
              label={t("books:duplicate.skip")}
              onPress={() => setOffline(undefined)}
            />
          </KeepForLater>
        )}
        {addWithoutScanningWithHint}
      </>
    );
  } else if (camera === "denied" || camera === "unavailable") {
    sheet = (
      <>
        <CameraProblem scanner={scanner} />
        {waitingLine}
        {addWithoutScanningWithHint}
      </>
    );
  } else {
    sheet = (
      <>
        {lookup.isPending ? (
          <Text style={styles.muted} accessibilityRole="text">
            {t("books:lookup.searching")}
          </Text>
        ) : code === "metadata_not_found" ? (
          <Problem text={t("books:lookup.notFound")}>
            <SecondaryButton
              label={t("enterByHand")}
              onPress={() => {
                router.push({
                  pathname: "/add-book",
                  params: { isbn: lookup.variables },
                });
                lookup.reset();
              }}
            />
          </Problem>
        ) : code === "metadata_unavailable" ? (
          <Problem text={t("books:lookup.unavailable")}>
            <SecondaryButton
              label={t("books:lookup.tryAgain")}
              onPress={() =>
                lookup.variables && lookup.mutate(lookup.variables)
              }
            />
          </Problem>
        ) : lookup.error ? (
          <AlertText style={styles.text}>
            {code === "invalid_isbn"
              ? t("invalid")
              : errorMessage(lookup.error)}
          </AlertText>
        ) : offline ? (
          <AlertText style={styles.text}>{t("invalid")}</AlertText>
        ) : (
          <>
            {message && <Text style={styles.status}>{message}</Text>}
            <Text style={styles.text}>{t("prompt")}</Text>
          </>
        )}
        {waitingLine}
        {addWithoutScanningWithHint}
      </>
    );
  }

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <ScannerCamera scanner={scanner} onCode={onCode} />
      <KeyboardAvoidingView behavior="padding" style={styles.layout}>
        <ScannerHeader scanner={scanner} title={t("title")} />
        <View style={styles.middle}>
          {camera === "running" && (
            <>
              <View style={styles.frame}>
                <View style={styles.line} />
              </View>
              <Text style={styles.hint}>
                {notIsbn ? t("notIsbn") : t("hint")}
              </Text>
            </>
          )}
        </View>
        <View
          style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 20) }]}
          accessibilityLabel={t("title")}
        >
          <ScrollView
            style={styles.sheetScroll}
            contentContainerStyle={styles.sheetContent}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
          >
            {sheet}
          </ScrollView>
          <View style={styles.footer}>
            <Text style={styles.count}>{t("added", { count })}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.back()}
              style={styles.done}
            >
              <Text style={styles.doneText}>{t("done")}</Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.scanner },
    layout: { flex: 1 },
    // Clipped when the card leaves it little room.
    middle: {
      flex: 1,
      minHeight: 0,
      overflow: "hidden",
      alignItems: "center",
      justifyContent: "center",
      gap: 16,
      paddingHorizontal: 16,
    },
    frame: {
      width: 290,
      maxWidth: "100%",
      height: 150,
      borderWidth: 2,
      borderColor: colors.white,
      borderRadius: 16,
    },
    line: {
      position: "absolute",
      left: 16,
      right: 16,
      top: 72,
      height: 2,
      borderRadius: 1,
      backgroundColor: colors.scanHighlight,
    },
    hint: {
      maxWidth: 250,
      textAlign: "center",
      fontSize: 14,
      lineHeight: 20,
      color: colors.onDarkMuted,
    },
    sheet: {
      ...readableColumn,
      maxHeight: "75%",
      flexShrink: 1,
      paddingTop: 20,
      paddingHorizontal: 20,
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      backgroundColor: colors.surface,
    },
    sheetScroll: { flexGrow: 0, flexShrink: 1 },
    sheetContent: { gap: 14, paddingBottom: 14 },
    text: { fontSize: 14, lineHeight: 20, color: colors.ink },
    muted: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    status: { fontSize: 14, lineHeight: 20, color: colors.accent },
    waiting: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    waitingText: { flex: 1 },
    withoutScanning: { alignItems: "center", gap: 2 },
    secondary: {
      fontSize: 13,
      lineHeight: 18,
      textAlign: "center",
      color: colors.inkMuted,
    },
    footer: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      paddingTop: 10,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    count: { flex: 1, fontSize: 13, lineHeight: 18, color: colors.inkMuted },
    done: { height: 44, paddingLeft: 16, justifyContent: "center" },
    doneText: { fontSize: 15, fontWeight: "600", color: colors.accent },
  }),
);

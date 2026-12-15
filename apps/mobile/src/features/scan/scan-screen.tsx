import { normalizeIsbn } from "@hootshelf/core";
import { useMutation } from "@tanstack/react-query";
import { type BarcodeScanningResult, CameraView } from "expo-camera";
import { ImpactFeedbackStyle, impactAsync } from "expo-haptics";
import { Image } from "expo-image";
import { router, useIsFocused } from "expo-router";
import { SymbolView } from "expo-symbols";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  KeyboardAvoidingView,
  Linking,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getBook } from "../../data/library.ts";
import { bookIdForIsbn, keepToAdd, toAddCount } from "../../data/to-add.ts";
import { localDb } from "../../local-db.ts";
import { colors } from "../../theme.ts";
import { useLocalData } from "../../use-local-data.ts";
import {
  type AddBookFlow,
  lookupIsbn,
  rememberLocation,
  useAddBook,
} from "../books/add-book-flow.ts";
import { Problem } from "../books/add-book-sheet.tsx";
import { KnownBook } from "../books/add-question.tsx";
import {
  reportAdded,
  reportMessage,
  startSession,
  useAdded,
} from "../books/added.ts";
import { OwnershipFields } from "../books/ownership.tsx";
import { useCameraAccess } from "../camera/use-camera-access.ts";
import {
  PrimaryButton,
  SecondaryButton,
  TextButton,
} from "../connect/form-controls.tsx";
import { errorCode, Unreachable, useErrorMessage } from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { readableColumn } from "../shell/layout.ts";
import { RefusalText } from "../shell/sheet.tsx";
import { refresh, useServerReachable } from "../sync/refresh.ts";
import { toDestination } from "./destination.ts";
import { FoundCard } from "./found-card.tsx";

type Camera = "asking" | "running" | "denied" | "unavailable";

/** What a barcode read without the server found in the phone's copy. */
type OfflineScan = {
  /** Null when the barcode is not a valid ISBN. */
  isbn13: string | null;
  bookId: string | null;
  /** The server was expected to answer but did not. */
  unreachable: boolean;
};

const dark = "#0e1110";
const scanLine = "#7fd1ae";
const lightText = "#d5d9d4";

// The camera sees a code many times a second: it counts once while it stays
// in view, and again once it was gone for 1.5 seconds.
const goneAfter = 1500;

function useBarcodeReader(onCode: (code: string) => void) {
  const last = useRef({ code: "", seenAt: 0 });
  return ({ data }: BarcodeScanningResult) => {
    const now = Date.now();
    if (data !== last.current.code || now - last.current.seenAt > goneAfter) {
      onCode(data);
    }
    last.current = { code: data, seenAt: now };
  };
}

/**
 * Adds books one after another by their barcodes, as the scan board and the
 * web's scan screen. While the server cannot be reached, a book the phone's
 * copy knows is shown, and an unknown one goes on the "To add" list.
 */
export function ScanScreen() {
  const { t } = useTranslation(["scan", "books", "common"]);
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const reachable = useServerReachable();
  const errorMessage = useErrorMessage();
  const { count, message } = useAdded();
  const waiting = useLocalData(toAddCount);
  const { step, request } = useCameraAccess();
  const [unavailable, setUnavailable] = useState(false);
  const [ready, setReady] = useState(false);
  const [torch, setTorch] = useState(false);
  const [notIsbn, setNotIsbn] = useState(false);
  const [genreId, setGenreId] = useState<string | null>(null);
  const [offline, setOffline] = useState<OfflineScan>();
  const cameraView = useRef<CameraView>(null);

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

  const camera: Camera =
    step === "granted"
      ? unavailable
        ? "unavailable"
        : ready
          ? "running"
          : "asking"
      : step === "denied-retry" || step === "denied-settings"
        ? "denied"
        : "asking";

  // A phone without a camera, such as the simulator, never gets the camera
  // ready; it lists no lenses either.
  useEffect(() => {
    if (step !== "granted") return;
    cameraView.current
      ?.getAvailableLensesAsync()
      .then((lenses) => setUnavailable(lenses.length === 0))
      .catch(() => {});
  }, [step]);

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
    if (!/^97[89]\d{10}$/.test(code)) {
      setNotIsbn(true);
      return;
    }
    reportMessage(undefined);
    setOffline(undefined);
    lookup.reset();
    if (reachable) lookup.mutate(code);
    else showOffline(code, false);
  };
  const readBarcode = useBarcodeReader(onCode);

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
          <Text style={styles.text} accessibilityRole="alert">
            {t("common:errors.network")}
          </Text>
        )}
        {offline.bookId ? (
          <KnownOffline bookId={offline.bookId} />
        ) : (
          <KeepForLater
            isbn13={offline.isbn13}
            flow={flow}
            onDone={() => setOffline(undefined)}
          />
        )}
        {addWithoutScanningWithHint}
      </>
    );
  } else if (camera === "denied" || camera === "unavailable") {
    sheet = (
      <>
        <Text style={styles.text} accessibilityRole="alert">
          {camera === "denied"
            ? t(process.env.EXPO_OS === "android" ? "deniedAndroid" : "denied")
            : t("unavailable")}
        </Text>
        {camera === "denied" &&
          (step === "denied-retry" ? (
            <SecondaryButton label={t("allowCamera")} onPress={request} />
          ) : (
            <SecondaryButton
              label={t("openSettings")}
              onPress={() => Linking.openSettings()}
            />
          ))}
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
          <Text style={styles.text} accessibilityRole="alert">
            {code === "invalid_isbn"
              ? t("invalid")
              : errorMessage(lookup.error)}
          </Text>
        ) : offline ? (
          <Text style={styles.text} accessibilityRole="alert">
            {t("invalid")}
          </Text>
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
      {/* The screen option for this works only on iOS. */}
      {process.env.EXPO_OS === "android" && (
        <StatusBar barStyle="light-content" />
      )}
      {step === "granted" && !unavailable && (
        <CameraView
          ref={cameraView}
          style={StyleSheet.absoluteFill}
          active={focused}
          enableTorch={torch}
          barcodeScannerSettings={{ barcodeTypes: ["ean13", "ean8"] }}
          onBarcodeScanned={focused ? readBarcode : undefined}
          onCameraReady={() => setReady(true)}
          onMountError={() => setUnavailable(true)}
        />
      )}
      <KeyboardAvoidingView behavior="padding" style={styles.layout}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("close")}
            onPress={() => router.back()}
            style={styles.headerButton}
          >
            {process.env.EXPO_OS === "android" ? (
              <SymbolView
                name={{ android: "close" }}
                size={22}
                tintColor={colors.white}
              />
            ) : (
              <Image
                source="sf:xmark"
                tintColor={colors.white}
                style={styles.icon}
              />
            )}
          </Pressable>
          <Text style={styles.title} accessibilityRole="header">
            {t("title")}
          </Text>
          {camera === "running" ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("torch")}
              accessibilityState={{ selected: torch }}
              onPress={() => setTorch(!torch)}
              style={styles.headerButton}
            >
              {process.env.EXPO_OS === "android" ? (
                <SymbolView
                  name={{ android: torch ? "flash_on" : "flash_off" }}
                  size={22}
                  tintColor={torch ? scanLine : colors.white}
                />
              ) : (
                <Image
                  source={torch ? "sf:bolt.fill" : "sf:bolt"}
                  tintColor={torch ? scanLine : colors.white}
                  style={styles.icon}
                />
              )}
            </Pressable>
          ) : (
            <View style={styles.headerButton} />
          )}
        </View>
        <View style={styles.middle}>
          {camera === "running" && (
            <>
              <View style={styles.frame}>
                <View style={styles.line} />
              </View>
              <Text
                style={styles.hint}
                accessibilityLiveRegion={notIsbn ? "polite" : undefined}
              >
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

/** A scanned book the phone's copy knows, with where its copies are. */
function KnownOffline({ bookId }: { bookId: string }) {
  const { t } = useTranslation("books");
  const owned = useLocalData(
    (db) => (getBook(db, bookId)?.copies.length ?? 0) > 0,
  );
  return (
    <KnownBook
      bookId={bookId}
      title={owned ? t("duplicate.title") : undefined}
    />
  );
}

/** Where an ISBN the phone does not know goes, kept on the "To add" list. */
function KeepForLater({
  isbn13,
  flow,
  onDone,
}: {
  isbn13: string;
  flow: AddBookFlow;
  onDone: () => void;
}) {
  const { t } = useTranslation(["scan", "books"]);
  const keep = () => {
    if (!flow.ready()) return;
    keepToAdd(localDb, {
      isbn13,
      destination: toDestination(flow.ownership),
      scannedAt: Date.now(),
    });
    rememberLocation(flow.ownership.locationId);
    reportMessage(t("offline.kept", { isbn: isbn13 }));
    onDone();
  };

  return (
    <>
      <View style={styles.problem}>
        <Text style={styles.isbn}>{t("offline.isbn", { isbn: isbn13 })}</Text>
        <Text style={styles.text}>{t("offline.unknown")}</Text>
      </View>
      <OwnershipFields value={flow.ownership} onChange={flow.setOwnership} />
      <RefusalText
        message={flow.personMissing ? t("books:add.choosePerson") : null}
      />
      <PrimaryButton label={t("offline.keep")} onPress={keep} />
      <TextButton label={t("books:duplicate.skip")} onPress={onDone} />
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: dark },
  layout: { flex: 1 },
  header: {
    height: 44,
    paddingHorizontal: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  headerButton: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  icon: { width: 22, height: 22 },
  title: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "600",
    color: colors.white,
  },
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
    backgroundColor: scanLine,
  },
  hint: {
    maxWidth: 250,
    textAlign: "center",
    fontSize: 14,
    lineHeight: 20,
    color: lightText,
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
  problem: { gap: 6 },
  isbn: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "600",
    color: colors.ink,
    fontVariant: ["tabular-nums"],
  },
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
});

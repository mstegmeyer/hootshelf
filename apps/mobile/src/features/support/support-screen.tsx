import {
  ErrorCode,
  finishTransaction,
  getAvailablePurchases,
  isUserCancelledError,
  type Purchase,
  useIAP,
} from "expo-iap";
import { Stack } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { themed, useThemed } from "../../use-colors.ts";
import { PrimaryButton } from "../shell/form-controls.tsx";
import { readableColumn } from "../shell/layout.ts";
import { RefusalText } from "../shell/sheet.tsx";

const tipOptions = [
  { sku: "dev.stegmeyer.hootshelf.tip.small", label: "tipSmall" },
  { sku: "dev.stegmeyer.hootshelf.tip.medium", label: "tipMedium" },
  { sku: "dev.stegmeyer.hootshelf.tip.large", label: "tipLarge" },
] as const;
const tipSkus: string[] = tipOptions.map((tip) => tip.sku);

// How long the store may take to connect before the screen gives up waiting.
const connectTimeout = 5000;

/**
 * Tips are consumables, so the store lets the same tip be given again.
 * A tip that fails to finish is finished the next time the screen opens.
 */
const finishTip = (purchase: Purchase) =>
  finishTransaction({ purchase, isConsumable: true }).catch(() => {});

const isPaidTip = (purchase: Purchase) =>
  tipSkus.includes(purchase.productId) &&
  purchase.purchaseState === "purchased";

/** Cancelled, or waiting for a parent's approval (Ask to Buy): no message. */
const endsQuietly = (error: unknown) =>
  isUserCancelledError(error) ||
  (error as { code?: unknown } | null)?.code === ErrorCode.DeferredPayment;

/** Three one-time tips through the store. A tip unlocks nothing. */
export function SupportScreen() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("support");
  const [buying, setBuying] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<"thanks" | "failed" | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [timedOut, setTimedOut] = useState(false);

  const { connected, products, fetchProducts, requestPurchase } = useIAP({
    onPurchaseSuccess: async (purchase) => {
      if (isPaidTip(purchase)) {
        setOutcome("thanks");
        await finishTip(purchase);
      }
      setBuying(null);
    },
    onPurchaseError: (error) => {
      setBuying(null);
      if (!endsQuietly(error)) setOutcome("failed");
    },
    onError: () => setLoadFailed(true),
  });

  useEffect(() => {
    const timer = setTimeout(() => setTimedOut(true), connectTimeout);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!connected) return;
    fetchProducts({ skus: tipSkus, type: "in-app" })
      .catch(() => setLoadFailed(true))
      .finally(() => setLoaded(true));
    // Tips paid for but not finished: the app closed first, finishing failed
    // or a parent approved one later. Google refunds purchases that stay
    // unfinished for three days. On iOS only the full history holds them.
    getAvailablePurchases({ onlyIncludeActiveItemsIOS: false })
      .then((purchases) => purchases.filter(isPaidTip).map(finishTip))
      .catch(() => {});
  }, [connected, fetchProducts]);

  const tips = tipOptions.flatMap(({ sku, label }) => {
    const product = products.find((candidate) => candidate.id === sku);
    return product ? [{ product, label: t(label) }] : [];
  });
  const unavailable = tips.length === 0 && (loaded || loadFailed || timedOut);

  const buy = async (sku: string) => {
    setBuying(sku);
    setOutcome(null);
    try {
      await requestPurchase({
        request: { apple: { sku }, google: { skus: [sku] } },
        type: "in-app",
      });
    } catch (error) {
      setBuying(null);
      if (!endsQuietly(error)) setOutcome("failed");
    }
  };

  return (
    <>
      <Stack.Screen options={{ title: t("title") }} />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
      >
        <Text style={styles.intro}>{t("intro")}</Text>
        {unavailable ? (
          <Text style={styles.intro}>{t("unavailable")}</Text>
        ) : (
          tips.length > 0 && (
            <View style={styles.card}>
              {tips.map(({ product, label }) => (
                <PrimaryButton
                  key={product.id}
                  label={`${label} · ${product.displayPrice}`}
                  busy={buying === product.id}
                  disabled={buying !== null}
                  onPress={() => buy(product.id)}
                />
              ))}
              <RefusalText
                message={outcome === "failed" ? t("failed") : null}
              />
              {outcome === "thanks" && (
                <Text style={styles.thanks} accessibilityRole="alert">
                  {t("thanks")}
                </Text>
              )}
            </View>
          )
        )}
      </ScrollView>
    </>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: { ...readableColumn, padding: 16, paddingBottom: 32, gap: 16 },
    intro: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    card: {
      gap: 14,
      padding: 16,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      backgroundColor: colors.surface,
    },
    thanks: { fontSize: 14, lineHeight: 20, color: colors.ink },
  }),
);

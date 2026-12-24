import { isHomeOnlyAddress, wishlistText } from "@hootshelf/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { listWanted } from "../../data/reading.ts";
import { linksAreOff } from "../../data/wishlist-links.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { callServer, errorCode, useErrorMessage } from "../server/call.ts";
import { useSession } from "../session/session.ts";
import { AlertText, announce } from "../shell/announce.tsx";
import { PrimaryButton, SecondaryButton } from "../shell/form-controls.tsx";
import { SheetContent } from "../shell/sheet.tsx";
import { useServerReachable, useSyncState } from "../sync/refresh.ts";
import { useWishlistLink, wishlistLinkKey } from "./queries.ts";

const share = (message: string) =>
  void Share.share({ message }).catch(() => {});

export function ShareWishlistSheet() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["wishlist", "common"]);
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const reachable = useServerReachable();
  const { buyLink, wishlistLinks } = useSyncState();
  const { server, user } = useSession();
  const userId = user?.id ?? "";
  const books = useLocalData((db) => listWanted(db, userId, "wishlist")).items;
  const link = useWishlistLink();
  const [switchedOff, setSwitchedOff] = useState(false);

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: wishlistLinkKey });
  const create = useMutation({
    mutationFn: () => callServer((api) => api.reading["wishlist-link"].$post()),
    networkMode: "always",
    onMutate: () => setSwitchedOff(false),
    onSuccess: ({ token }) =>
      queryClient.setQueryData(wishlistLinkKey, { token }),
    onSettled: refresh,
  });
  const switchOff = useMutation({
    mutationFn: () =>
      callServer((api) => api.reading["wishlist-link"].$delete()),
    networkMode: "always",
    onSuccess: () => {
      queryClient.setQueryData(wishlistLinkKey, { token: null });
      // The snackbar would be drawn behind the sheet.
      setSwitchedOff(true);
      announce(t("dialog.switchedOff"));
    },
    onError: (error) => Alert.alert(errorMessage(error)),
    onSettled: refresh,
  });

  const ask = (kind: "newLink" | "switchOff", confirm: () => void) =>
    Alert.alert(t(`${kind}.title`), t(`${kind}.text`), [
      { text: t("common:form.cancel"), style: "cancel" },
      { text: t(`${kind}.action`), style: "destructive", onPress: confirm },
    ]);

  const token = reachable ? link.data?.token : undefined;
  const url = token ? `${server}/wish/${token}` : null;
  const homeOnly = isHomeOnlyAddress(server ?? "");
  const text = () =>
    share(
      wishlistText(
        t("heading", { name: user?.name }),
        books.map((item) => item.book),
      ),
    );
  const textButton = (Button: typeof PrimaryButton) => (
    <Button
      key="text"
      label={t("dialog.sendText")}
      disabled={books.length === 0}
      onPress={text}
    />
  );
  /** The button for the link and the list as text, the recommended one first. */
  const buttons = (label: string, onPress: () => void, busy = false) => {
    const LinkButton = homeOnly ? SecondaryButton : PrimaryButton;
    const linkButton = (
      <LinkButton key="link" label={label} disabled={busy} onPress={onPress} />
    );
    return homeOnly
      ? [textButton(PrimaryButton), linkButton]
      : [linkButton, textButton(SecondaryButton)];
  };

  const reach = homeOnly ? (
    <Text style={styles.warning}>{t("dialog.homeOnly")}</Text>
  ) : (
    <Text style={styles.hint}>{t("dialog.reachSend")}</Text>
  );
  const createFailed = create.isError && (
    <AlertText style={styles.error}>{t("dialog.createFailed")}</AlertText>
  );

  if (
    linksAreOff(wishlistLinks, errorCode(link.error), errorCode(create.error))
  ) {
    return (
      <SheetContent title={t("share")} footer={textButton(PrimaryButton)}>
        <Text style={styles.lead}>{t("dialog.linksOff")}</Text>
      </SheetContent>
    );
  }

  return (
    <SheetContent
      title={t("share")}
      footer={
        <>
          {switchedOff && (
            <Text style={styles.done}>{t("dialog.switchedOff")}</Text>
          )}
          {url
            ? buttons(t("dialog.sendLink"), () =>
                share(t("dialog.message", { url })),
              )
            : reachable && link.data
              ? buttons(
                  t("dialog.create"),
                  () => create.mutate(),
                  create.isPending,
                )
              : textButton(PrimaryButton)}
        </>
      }
    >
      <Text style={styles.lead}>
        {buyLink ? t("dialog.lead") : t("dialog.leadNoBuy")}
      </Text>
      <Text style={styles.surprise}>{t("dialog.surprise")}</Text>
      {!reachable ? (
        <Text style={styles.banner}>{t("dialog.offline")}</Text>
      ) : link.isPending ? (
        <ActivityIndicator />
      ) : link.isError && !link.data ? (
        <View style={styles.failed}>
          <AlertText style={styles.surprise}>{t("dialog.notLoaded")}</AlertText>
          <SecondaryButton
            label={t("common:errors.retry")}
            onPress={() => void link.refetch()}
          />
        </View>
      ) : (
        <>
          {url && (
            <Text
              selectable
              numberOfLines={1}
              accessibilityLabel={`${t("dialog.linkLabel")}, ${url}`}
              style={styles.field}
            >
              {url}
            </Text>
          )}
          {reach}
          {createFailed}
          {url && (
            <View style={styles.rows}>
              <Pressable
                accessibilityRole="button"
                disabled={create.isPending}
                onPress={() => ask("newLink", () => create.mutate())}
                style={({ pressed }) => [styles.row, pressed && styles.pressed]}
              >
                <Text style={styles.rowText}>{t("newLink.action")}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={switchOff.isPending}
                onPress={() => ask("switchOff", () => switchOff.mutate())}
                style={({ pressed }) => [
                  styles.row,
                  styles.rowLine,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={[styles.rowText, styles.danger]}>
                  {t("switchOff.action")}
                </Text>
              </Pressable>
            </View>
          )}
        </>
      )}
    </SheetContent>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    lead: { fontSize: 15, lineHeight: 21, color: colors.ink },
    surprise: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    hint: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
    warning: {
      padding: 10,
      borderRadius: 8,
      overflow: "hidden",
      fontSize: 13,
      lineHeight: 18,
      color: colors.lent,
      backgroundColor: colors.lentTint,
    },
    banner: {
      padding: 12,
      borderRadius: 10,
      overflow: "hidden",
      fontSize: 14,
      lineHeight: 20,
      color: colors.ink,
      backgroundColor: colors.accentTint,
    },
    field: {
      padding: 12,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.control,
      fontSize: 14,
      lineHeight: 20,
      color: colors.ink,
    },
    error: { fontSize: 14, lineHeight: 20, color: colors.danger },
    failed: { gap: 8 },
    done: {
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderRadius: 10,
      overflow: "hidden",
      fontSize: 15,
      lineHeight: 20,
      color: colors.onInk,
      backgroundColor: colors.ink,
    },
    rows: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
    },
    row: { minHeight: 48, justifyContent: "center", paddingHorizontal: 14 },
    rowLine: { borderTopWidth: 1, borderTopColor: colors.border },
    rowText: { fontSize: 16, lineHeight: 22, color: colors.accent },
    danger: { color: colors.danger },
    pressed: { opacity: 0.6 },
  }),
);

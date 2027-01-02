import { isHomeOnlyAddress, wishlistText } from "@hootshelf/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Alert,
  type HostInstance,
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
import { callServer, errorCode } from "../server/call.ts";
import { useSession } from "../session/session.ts";
import { AlertText } from "../shell/announce.tsx";
import { PrimaryButton, SecondaryButton } from "../shell/form-controls.tsx";
import { HeldRow } from "../shell/held-row.tsx";
import { SheetContent } from "../shell/sheet.tsx";
import { type HeldKey, heldDeletions, useHeld } from "../sync/held.ts";
import { useServerReachable, useSyncState } from "../sync/refresh.ts";
import { useWishlistLink, wishlistLinkKey } from "./queries.ts";

/** Everybody has one link at most. */
const ownLink: HeldKey = "wishlistLink:own";

const share = (message: string) =>
  void Share.share({ message }).catch(() => {});

export function ShareWishlistSheet() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["wishlist", "common"]);
  const queryClient = useQueryClient();
  const reachable = useServerReachable();
  const { wishlistLinks } = useSyncState();
  const { server, user } = useSession();
  const userId = user?.id ?? "";
  const books = useLocalData((db) => listWanted(db, userId, "wishlist")).items;
  const link = useWishlistLink();
  const { has, hold } = useHeld();
  const isOff = has(ownLink);
  const linkText = useRef<HostInstance>(null);

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: wishlistLinkKey });
  const create = useMutation({
    mutationFn: () => callServer((api) => api.reading["wishlist-link"].$post()),
    networkMode: "always",
    // When another device has switched the link off since, the deletion still
    // held here would take the new one.
    onMutate: () => heldDeletions.drop(ownLink),
    onSuccess: ({ token }) =>
      queryClient.setQueryData(wishlistLinkKey, { token }),
    onSettled: refresh,
  });
  const switchOff = () =>
    hold({
      keys: [ownLink],
      name: t("dialog.linkLabel"),
      send: async () => {
        await callServer((api) => api.reading["wishlist-link"].$delete());
        queryClient.setQueryData(wishlistLinkKey, { token: null });
      },
      refresh,
    });

  const askForNewLink = () =>
    Alert.alert(t("newLink.title"), t("newLink.text"), [
      { text: t("common:form.cancel"), style: "cancel" },
      {
        text: t("newLink.action"),
        style: "destructive",
        onPress: () => create.mutate(),
      },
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
  const buttons = (
    label: string,
    onPress: () => void,
    state: { busy?: boolean; disabled?: boolean },
  ) => {
    const LinkButton = homeOnly ? SecondaryButton : PrimaryButton;
    const linkButton = (
      <LinkButton key="link" label={label} onPress={onPress} {...state} />
    );
    return homeOnly
      ? [textButton(PrimaryButton), linkButton]
      : [linkButton, textButton(SecondaryButton)];
  };

  const reach = homeOnly && (
    <Text style={styles.warning}>{t("dialog.homeOnly")}</Text>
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
          {url
            ? buttons(
                t("dialog.sendLink"),
                () => share(t("dialog.message", { url })),
                { disabled: isOff },
              )
            : reachable && link.data
              ? buttons(t("dialog.create"), () => create.mutate(), {
                  busy: create.isPending,
                })
              : textButton(PrimaryButton)}
          <Text style={styles.surprise}>{t("dialog.surprise")}</Text>
        </>
      }
    >
      <Text style={styles.lead}>{t("dialog.lead")}</Text>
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
          {(url || isOff) && (
            <HeldRow
              held={ownLink}
              label={t("dialog.switchedOff")}
              nameRef={linkText}
              slimStyle={[styles.rows, styles.slim]}
            >
              {url && (
                <View style={styles.link}>
                  <Text
                    ref={linkText}
                    selectable
                    numberOfLines={1}
                    accessibilityLabel={`${t("dialog.linkLabel")}, ${url}`}
                    style={styles.field}
                  >
                    {url}
                  </Text>
                  {reach}
                  {createFailed}
                  <View style={styles.rows}>
                    <Pressable
                      accessibilityRole="button"
                      disabled={create.isPending}
                      onPress={askForNewLink}
                      style={({ pressed }) => [
                        styles.row,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text style={styles.rowText}>{t("newLink.action")}</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      onPress={switchOff}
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
                </View>
              )}
            </HeldRow>
          )}
          {!url && reach}
          {!url && createFailed}
        </>
      )}
    </SheetContent>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    lead: { fontSize: 15, lineHeight: 21, color: colors.ink },
    surprise: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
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
    link: { gap: 18 },
    rows: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
    },
    slim: { paddingHorizontal: 14 },
    row: { minHeight: 48, justifyContent: "center", paddingHorizontal: 14 },
    rowLine: { borderTopWidth: 1, borderTopColor: colors.border },
    rowText: { fontSize: 16, lineHeight: 22, color: colors.accent },
    danger: { color: colors.danger },
    pressed: { opacity: 0.6 },
  }),
);

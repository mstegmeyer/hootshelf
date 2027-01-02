import { isHomeOnlyAddress, wishlistText } from "@hootshelf/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Alert,
  type HostInstance,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { linksAreOff } from "../../data/wishlist-links.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { callServer, errorCode } from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { useSession } from "../session/session.ts";
import { showActionMenu } from "../shell/action-menu";
import { AlertText } from "../shell/announce.tsx";
import { useCard } from "../shell/card.ts";
import { PrimaryButton, SecondaryButton } from "../shell/form-controls.tsx";
import { HeldRow } from "../shell/held-row.tsx";
import { MoreButton } from "../shell/more-button.tsx";
import { SendAndCopy } from "../shell/send-and-copy.tsx";
import { SheetContent } from "../shell/sheet.tsx";
import { SwitchSetting } from "../shell/switch-setting.tsx";
import { type HeldKey, heldDeletions, useHeld } from "../sync/held.ts";
import { useServerReachable, useSyncState } from "../sync/refresh.ts";
import { useWishlist } from "./own-wishlist.tsx";
import { useWishlistLink, wishlistLinkKey } from "./queries.ts";
import { WishlistPreview } from "./wishlist-preview.tsx";

/** Everybody has one link at most. */
const ownLink: HeldKey = "wishlistLink:own";

const share = (message: string) =>
  void Share.share({ message }).catch(() => {});

export function ShareWishlistSheet() {
  const styles = useThemed(themedStyles);
  const card = useCard();
  const { t } = useTranslation(["wishlist", "common", "sync"]);
  const queryClient = useQueryClient();
  const reachable = useServerReachable();
  const { wishlistLinks } = useSyncState();
  const { server, user } = useSession();
  const books = useWishlist().items;
  const link = useWishlistLink();
  const { has, hold, undo } = useHeld();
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
  const isOpen = create.isPending || (Boolean(link.data?.token) && !isOff);
  const isClosed = isOff || (link.data?.token === null && !create.isPending);

  const sendText = () =>
    share(
      wishlistText(
        t("heading", { name: user?.name }),
        books.map((item) => item.book),
      ),
    );

  const toggle = (open: boolean) => {
    if (create.isPending) return;
    if (!open) switchOff();
    // Undone, the same link stays. Too late for that once it is on its way.
    else if (isOff) undo(ownLink);
    else create.mutate();
  };

  const openMenu = () =>
    showActionMenu({
      title: t("share"),
      message: reachable ? undefined : t("sync:needsServer"),
      cancel: t("common:form.cancel"),
      actions: [
        {
          label: t("dialog.sendText"),
          disabled: books.length === 0,
          onPress: sendText,
        },
        ...(url && !isOff
          ? [{ label: t("newLink.action"), onPress: askForNewLink }]
          : []),
      ],
    });

  if (
    linksAreOff(wishlistLinks, errorCode(link.error), errorCode(create.error))
  ) {
    return (
      <SheetContent
        title={t("share")}
        footer={
          <PrimaryButton
            label={t("dialog.sendText")}
            disabled={books.length === 0}
            onPress={sendText}
          />
        }
      >
        <Text style={styles.lead}>{t("dialog.linksOff")}</Text>
      </SheetContent>
    );
  }

  return (
    <SheetContent
      title={t("share")}
      footer={<Text style={styles.muted}>{t("preview.between")}</Text>}
    >
      <SwitchSetting
        title={t("preview.open")}
        hint={t("preview.openHint")}
        value={isOpen}
        disabled={!reachable || !link.data}
        onChange={toggle}
      />
      {!reachable ? (
        <NeedsServerHint />
      ) : link.isPending ? (
        <ActivityIndicator />
      ) : (
        link.isError &&
        !link.data && (
          <View style={styles.failed}>
            <AlertText style={styles.muted}>{t("dialog.notLoaded")}</AlertText>
            <SecondaryButton
              label={t("common:errors.retry")}
              onPress={() => void link.refetch()}
            />
          </View>
        )
      )}
      {(url || isOff) && (
        <HeldRow
          held={ownLink}
          label={t("dialog.switchedOff")}
          nameRef={linkText}
          slimStyle={[card, styles.slim]}
        >
          {url && (
            <View style={styles.link}>
              <Text
                ref={linkText}
                selectable
                accessibilityLabel={`${t("dialog.linkLabel")}, ${url}`}
                style={styles.field}
              >
                {url}
              </Text>
              {homeOnly && (
                <Text style={styles.warning}>{t("dialog.homeOnly")}</Text>
              )}
              <SendAndCopy
                key={url}
                message={t("dialog.message", { url })}
                copied={url}
                primary={!homeOnly}
              />
            </View>
          )}
        </HeldRow>
      )}
      {create.isError && (
        <AlertText style={styles.error}>{t("dialog.createFailed")}</AlertText>
      )}
      <View style={styles.surprise}>
        <Text style={[styles.muted, styles.fill]}>{t("preview.surprise")}</Text>
        <MoreButton label={t("preview.menu")} onPress={openMenu} />
      </View>
      <WishlistPreview
        items={books}
        name={user?.name ?? ""}
        closed={isClosed}
      />
    </SheetContent>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    lead: { fontSize: 15, lineHeight: 21, color: colors.ink },
    muted: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    warning: {
      padding: 10,
      borderRadius: 8,
      overflow: "hidden",
      fontSize: 13,
      lineHeight: 18,
      color: colors.lent,
      backgroundColor: colors.lentTint,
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
    link: { gap: 10 },
    slim: { paddingHorizontal: 14 },
    surprise: { flexDirection: "row", alignItems: "center", gap: 8 },
    fill: { flex: 1 },
  }),
);

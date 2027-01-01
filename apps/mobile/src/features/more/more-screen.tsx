import { type Href, router, Stack } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { hasHousehold } from "../../data/household.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { Rows, rowStylesThemed, Section } from "../books/section.tsx";
import { useRemindersState } from "../loans/reminders.ts";
import { usePageEnd } from "../player/mini-player.tsx";
import { unsent, useConfirmSignOut } from "../session/confirm-sign-out.ts";
import { signOut, useSession } from "../session/session.ts";
import { Chevron } from "../shell/chevron.tsx";
import { useTakesLong } from "../shell/form-controls.tsx";
import { readableColumn } from "../shell/layout.ts";
import { Ring } from "../shell/ring.tsx";
import { PlatformSymbol, type SymbolName } from "../shell/symbol.tsx";
import { usePullToRefresh } from "../sync/refresh.ts";
import { useStatus } from "../sync/status.ts";

type Entry = {
  key: string;
  icon: SymbolName;
  title: string;
  subtitle?: string;
  detail?: string;
  href?: Href;
  /** A page that opens in the browser. */
  url?: string;
  onPress?: () => void;
  /** It is under way and takes no press. */
  busy?: boolean;
  destructive?: boolean;
};

const iconSize = 20;

/**
 * What has no tab of its own: how the phone stands with the server, the
 * household and the library's management, the settings, the account with its
 * server, and signing out.
 */
export function MoreScreen() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation([
    "common",
    "genres",
    "downloads",
    "account",
    "settings",
    "support",
    "notifications",
    "server",
    "more",
  ]);
  const { user, server } = useSession();
  const { lines } = useStatus();
  const household = useLocalData(hasHousehold);
  const remindersOn = useRemindersState() === "on";
  const confirmSignOut = useConfirmSignOut();
  const { inset, scroll } = usePageEnd();
  const { refreshing, onRefresh } = usePullToRefresh();

  // Until the answers to held deletions are there.
  const [isSending, setIsSending] = useState(false);
  const askToSignOut = async () => {
    if (!user) return;
    setIsSending(true);
    const lost = await unsent().finally(() => setIsSending(false));
    if (await confirmSignOut(user.name, lost)) signOut();
  };

  const groups: { key: string; title?: string; entries: Entry[] }[] = [
    { key: "status", entries: lines },
    {
      key: "library",
      title: t("common:nav.library"),
      entries: [
        ...(household
          ? [
              {
                key: "household",
                icon: "person.2" as const,
                title: t("common:nav.household"),
                href: "/more/household" as const,
              },
            ]
          : []),
        {
          key: "locations",
          icon: "mappin.and.ellipse",
          title: t("common:nav.locations"),
          href: "/locations",
        },
        {
          key: "genres",
          icon: "tag",
          title: t("genres:title"),
          href: "/genres",
        },
        {
          key: "downloads",
          icon: "tray.and.arrow.down",
          title: t("downloads:title"),
          href: "/downloads",
        },
      ],
    },
    {
      key: "settings",
      title: t("settings:title"),
      entries: [
        {
          key: "listening",
          icon: "headphones",
          title: t("settings:pages.listening.title"),
          href: "/listening",
        },
        {
          key: "notifications",
          icon: "bell",
          title: t("notifications:title"),
          detail: remindersOn ? t("notifications:on") : t("notifications:off"),
          href: "/notifications",
        },
      ],
    },
    {
      key: "account",
      title: t("server:accountAndServer"),
      entries: [
        {
          key: "account",
          icon: "person.crop.circle",
          title: t("account:title"),
          detail: user?.name,
          href: "/account",
        },
        {
          key: "server",
          icon: "server.rack",
          title: t("server:title"),
          detail: server?.replace(/^https?:\/\//, ""),
          href: "/server",
        },
        ...(user?.role === "admin"
          ? [
              {
                key: "users",
                icon: "person.badge.key" as const,
                title: t("common:account.users"),
                href: "/users" as const,
              },
            ]
          : []),
      ],
    },
    {
      key: "support",
      entries: [
        {
          key: "support",
          icon: "heart",
          title: t("support:menu"),
          href: "/support",
        },
        {
          key: "openSource",
          icon: "shippingbox",
          title: t("settings:pages.openSource.title"),
          href: "/open-source",
        },
        {
          key: "privacyPolicy",
          icon: "hand.raised",
          title: t("more:privacyPolicy.title"),
          url: t("more:privacyPolicy.url"),
        },
      ],
    },
    {
      key: "signOut",
      entries: [
        {
          key: "signOut",
          icon: "rectangle.portrait.and.arrow.right",
          title: t("common:account.signOut"),
          destructive: true,
          busy: isSending,
          onPress: askToSignOut,
        },
      ],
    },
  ];

  return (
    <>
      <Stack.Screen options={{ title: t("common:nav.more") }} />
      <ScrollView
        {...scroll}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[styles.content, { marginBottom: inset }]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {groups
          .filter((group) => group.entries.length > 0)
          .map((group) => {
            const rows = (
              <Rows key={group.key}>
                {group.entries.map(({ key, ...entry }, index) => (
                  <EntryRow key={key} {...entry} first={index === 0} />
                ))}
              </Rows>
            );
            return group.title ? (
              <Section key={group.key} title={group.title}>
                {rows}
              </Section>
            ) : (
              rows
            );
          })}
      </ScrollView>
    </>
  );
}

/** A row without a target or an action only informs. */
function EntryRow({
  icon,
  title,
  subtitle,
  detail,
  href,
  url,
  onPress,
  busy = false,
  destructive,
  first,
}: Omit<Entry, "key"> & { first: boolean }) {
  const rowStyles = useThemed(rowStylesThemed);
  const styles = useThemed(themedStyles);
  const colors = useColors();
  const press = href
    ? () => router.push(href)
    : url
      ? () => Linking.openURL(url)
      : onPress;
  // Otherwise iOS reads out the symbol's own name in between.
  const label = [title, subtitle, detail].filter(Boolean).join(", ");
  const rowStyle = [rowStyles.row, styles.row, !first && rowStyles.rowLine];
  const takesLong = useTakesLong(busy);
  const iconColor = destructive ? colors.danger : colors.accent;
  const content = (
    <>
      {takesLong ? (
        <View style={styles.ring}>
          <Ring phase="working" color={iconColor} />
        </View>
      ) : (
        <PlatformSymbol name={icon} size={iconSize} color={iconColor} contain />
      )}
      <View style={rowStyles.rowBeside}>
        <Text style={[styles.title, destructive && styles.destructive]}>
          {title}
        </Text>
        {subtitle && <Text style={rowStyles.rowDetail}>{subtitle}</Text>}
      </View>
      {detail && (
        <Text style={styles.detail} numberOfLines={1}>
          {detail}
        </Text>
      )}
      {href && <Chevron direction="right" />}
      {url && (
        <PlatformSymbol
          name="arrow.up.right"
          size={14}
          color={colors.inkMuted}
        />
      )}
    </>
  );
  if (!press) {
    return (
      <View accessible accessibilityLabel={label} style={rowStyle}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole={url ? "link" : "button"}
      accessibilityLabel={label}
      // Not the prop `disabled`: a screen reader or a keyboard would lose its place.
      accessibilityState={{ busy, disabled: busy }}
      onPress={busy ? undefined : press}
      style={({ pressed }) => [rowStyle, pressed && !busy && styles.pressed]}
    >
      {content}
    </Pressable>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: { ...readableColumn, padding: 16, paddingBottom: 32, gap: 16 },
    row: { flexWrap: "nowrap", columnGap: 12, minHeight: 48 },
    // In the icon's place, which it must not change.
    ring: {
      width: iconSize,
      height: iconSize,
      alignItems: "center",
      justifyContent: "center",
    },
    pressed: { opacity: 0.5 },
    title: { fontSize: 15, lineHeight: 20, color: colors.ink },
    destructive: { color: colors.danger },
    detail: { flexShrink: 1, fontSize: 15, color: colors.inkMuted },
  }),
);

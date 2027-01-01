import { type Href, router, Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import {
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
import { usePageEnd } from "../player/mini-player.tsx";
import { useSession } from "../session/session.ts";
import { Chevron } from "../shell/chevron.tsx";
import { readableColumn } from "../shell/layout.ts";
import { PlatformSymbol, type SymbolName } from "../shell/symbol.tsx";
import { usePullToRefresh } from "../sync/refresh.ts";
import { useStatus } from "../sync/status.ts";
import { openYou } from "../you/open-you.ts";

type Entry = {
  key: string;
  icon: SymbolName;
  title: string;
  subtitle?: string;
  detail?: string;
  href?: Href;
  onPress?: () => void;
};

const iconSize = 20;

/**
 * What has no tab of its own: how the phone stands with the server, the
 * household, the places and the way to your settings.
 */
export function MoreScreen() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["common", "you"]);
  const { user } = useSession();
  const { lines } = useStatus();
  const household = useLocalData(hasHousehold);
  const { inset, scroll } = usePageEnd();
  const { refreshing, onRefresh } = usePullToRefresh();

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
      ],
    },
    {
      key: "you",
      entries: [
        {
          key: "you",
          icon: "person.crop.circle",
          title: t("you:title"),
          detail: user?.name,
          onPress: () => openYou(),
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
        contentContainerStyle={[styles.content, { paddingBottom: 32 + inset }]}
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
  onPress,
  first,
}: Omit<Entry, "key"> & { first: boolean }) {
  const rowStyles = useThemed(rowStylesThemed);
  const styles = useThemed(themedStyles);
  const colors = useColors();
  const press = href ? () => router.push(href) : onPress;
  // Otherwise iOS reads out the symbol's own name in between.
  const label = [title, subtitle, detail].filter(Boolean).join(", ");
  const rowStyle = [rowStyles.row, styles.row, !first && rowStyles.rowLine];
  const content = (
    <>
      <PlatformSymbol
        name={icon}
        size={iconSize}
        color={colors.accent}
        contain
      />
      <View style={rowStyles.rowBeside}>
        <Text style={styles.title}>{title}</Text>
        {subtitle && <Text style={rowStyles.rowDetail}>{subtitle}</Text>}
      </View>
      {detail && (
        <Text style={styles.detail} numberOfLines={1}>
          {detail}
        </Text>
      )}
      {href && <Chevron direction="right" />}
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
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={press}
      style={({ pressed }) => [rowStyle, pressed && styles.pressed]}
    >
      {content}
    </Pressable>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: { ...readableColumn, padding: 16, gap: 16 },
    row: { flexWrap: "nowrap", columnGap: 12, minHeight: 48 },
    pressed: { opacity: 0.5 },
    title: { fontSize: 15, lineHeight: 20, color: colors.ink },
    detail: { flexShrink: 1, fontSize: 15, color: colors.inkMuted },
  }),
);

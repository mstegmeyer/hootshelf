import { firstLine } from "@hootshelf/core";
import type { Ref } from "react";
import { useTranslation } from "react-i18next";
import {
  StyleSheet,
  Text,
  View,
  type ViewInstance,
  type ViewProps,
} from "react-native";
import type { BookDetail } from "../../data/library.ts";
import { householdReading } from "../../data/reading.ts";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { Stars } from "../reading/stars.tsx";
import { useSession } from "../session/session.ts";
import { coverColor } from "./cover-place.ts";
import { sectionTitleStyle } from "./section.tsx";
import { StatusLine } from "./status-line.tsx";

/** The other household members' status for the book; hidden when none. */
export function WhatOthersThink({
  book,
  ...box
}: { book: BookDetail } & Pick<ViewProps, "onLayout"> & {
    ref: Ref<ViewInstance>;
  }) {
  const sectionTitle = useThemed(sectionTitleStyle);
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("reading");
  const format = useFormat();
  const userId = useSession().user?.id ?? "";
  const members =
    useLocalData((db) => householdReading(db, userId, book.id))?.items ?? [];
  if (members.length === 0) return null;

  const describe = (member: (typeof members)[number]) => {
    if (member.status === "read") {
      if (!member.endedOn) return t("statuses.read");
      const month = format.monthYear(member.endedOn);
      return (
        <StatusLine
          icon="finished"
          label={t("household.readOn", { month })}
          style={styles.describe}
        >
          {month}
        </StatusLine>
      );
    }
    if (member.status === "reading" && member.startedOn) {
      return t("household.readingSince", {
        date: format.day(member.startedOn),
      });
    }
    return t(`statuses.${member.status}`);
  };

  return (
    <View {...box} style={styles.household}>
      <Text style={sectionTitle} accessibilityRole="header">
        {t("household.title")}
      </Text>
      {members.map((member) => (
        <View key={member.user.id} style={styles.member}>
          <View
            style={[
              styles.avatar,
              { backgroundColor: coverColor(member.user.id) },
            ]}
          >
            <Text style={styles.initial}>
              {member.user.name.charAt(0).toUpperCase()}
            </Text>
          </View>
          <View style={styles.memberText}>
            <Text style={styles.name}>{member.user.name}</Text>
            {member.status === "read" && member.endedOn ? (
              describe(member)
            ) : (
              <Text style={styles.describe}>{describe(member)}</Text>
            )}
            {member.rating !== null && <Stars rating={member.rating} />}
            {member.note && (
              <Text style={styles.describe} numberOfLines={1}>
                {firstLine(member.note)}
              </Text>
            )}
          </View>
        </View>
      ))}
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    household: {
      gap: 14,
      padding: 16,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      backgroundColor: colors.surface,
    },
    member: { flexDirection: "row", alignItems: "center", gap: 12 },
    avatar: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: "center",
      justifyContent: "center",
    },
    initial: { fontSize: 14, fontWeight: "600", color: colors.white },
    memberText: { flex: 1, gap: 2 },
    name: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
    },
    describe: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  }),
);

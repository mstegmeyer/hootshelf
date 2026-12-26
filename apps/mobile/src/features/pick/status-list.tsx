import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { themed, useThemed } from "../../use-colors.ts";
import { statusIcons } from "../reading/status-icons.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { ListRow } from "../shell/list-row.tsx";
import type { PickRequest, StatusChoice } from "../shell/picker-handover.ts";
import { SheetContent } from "../shell/sheet.tsx";
import { useServerReachable } from "../sync/refresh.ts";

const statuses = ["want", "reading", "read", "abandoned"] as const;

/** The statuses, and below them what takes the current one back. */
export function StatusList({
  request,
  answer,
}: {
  request: PickRequest & { kind: "status" };
  /** Runs `deliver` unless the opener is gone. */
  answer: (deliver: () => void) => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["reading", "reader"]);
  const reachable = useServerReachable();
  const { value } = request;
  const choose = (choice: StatusChoice) => {
    router.back();
    answer(() => request.onPick(choice));
  };

  return (
    <SheetContent
      title={request.title}
      footer={
        value && (
          <View>
            {value === "read" && (
              <ListRow
                label={t("book.notFinished")}
                role="button"
                line="none"
                onPress={() => choose("notFinished")}
              />
            )}
            <ListRow
              label={t("book.clear")}
              role="button"
              line="none"
              danger
              disabled={!reachable || request.clearing}
              onPress={() => choose("clear")}
            />
            {!reachable && <NeedsServerHint />}
          </View>
        )
      }
    >
      <View style={styles.statuses}>
        {statuses.map((status) => (
          <ListRow
            key={status}
            label={
              status === "reading" && value === "read"
                ? t("reader:readAgain")
                : t(`statuses.${status}`)
            }
            icon={statusIcons[status]}
            selected={status === value}
            disabled={status === "abandoned" && value === "read"}
            onPress={() => choose(status)}
          />
        ))}
      </View>
    </SheetContent>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    statuses: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
  }),
);

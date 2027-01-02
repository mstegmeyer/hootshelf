import { useMutation, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import { themed, useThemed } from "../../use-colors.ts";
import { callServer, errorCode, useErrorMessage } from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { PrimaryButton, SecondaryButton } from "../shell/form-controls.tsx";
import { RefusalText, SheetContent } from "../shell/sheet.tsx";
import { showSnackbar } from "../shell/snackbar.tsx";
import { useServerReachable } from "../sync/refresh.ts";
import { Avatar } from "../you/avatar.tsx";
import { type ListedUser, useListedUser, usersKey } from "./listed-user.ts";

/** Asks before a user is removed, with their picture. */
export function RemoveUserSheet() {
  const { id } = useLocalSearchParams<{ id: string }>();
  // Kept, because the list drops them before the sheet has closed.
  const [user] = useState(useListedUser(id));
  return user ? <RemoveUser user={user} /> : null;
}

function RemoveUser({ user: { id, name } }: { user: ListedUser }) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["users", "common"]);
  const errorMessage = useErrorMessage();
  const reachable = useServerReachable();
  const queryClient = useQueryClient();
  const isOpen = useRef(true);
  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);

  const why = (error: Error) =>
    errorCode(error) === "last_admin" ? t("lastAdmin") : errorMessage(error);
  const remove = useMutation({
    mutationFn: () =>
      callServer((api) => api.users[":id"].$delete({ param: { id } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: usersKey }),
    onError: (error) => {
      if (!isOpen.current) {
        showSnackbar({ message: why(error), tone: "error" });
      }
    },
  });

  return (
    <SheetContent
      title={t("removeTitle", { name })}
      footer={
        <>
          {!reachable && <NeedsServerHint />}
          <RefusalText message={remove.error ? why(remove.error) : null} />
          <PrimaryButton
            danger
            label={t("remove")}
            busy={remove.isPending}
            disabled={!reachable}
            // Called only while the sheet is open, so it closes no other page.
            onPress={() =>
              remove.mutate(undefined, { onSuccess: () => router.back() })
            }
          />
          <SecondaryButton
            label={t("removeKeep", { name })}
            onPress={() => router.back()}
          />
        </>
      }
    >
      <View style={styles.person}>
        <Avatar id={id} name={name} size={72} />
      </View>
      <Text style={styles.text}>{t("removeAccount", { name })}</Text>
      <Text style={styles.text}>{t("removeStays")}</Text>
    </SheetContent>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    person: { alignItems: "center" },
    text: { fontSize: 15, lineHeight: 22, color: colors.ink },
  }),
);

import { useMutation, useQuery } from "@tanstack/react-query";
import Constants from "expo-constants";
import { Stack } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import { serverOrigin } from "../../data/server-address.ts";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { Rows, rowStylesThemed } from "../books/section.tsx";
import { PlainHttpNote } from "../connect/plain-http-note.tsx";
import {
  checkServer,
  checkTimeoutSeconds,
  type VerifySameServerResult,
  verifySameServer,
} from "../connect/server.ts";
import { changeServer, getSession, useSession } from "../session/session.ts";
import { Field, PrimaryButton } from "../shell/form-controls.tsx";
import { FormCard, FormPage, Saved } from "../shell/form-page.tsx";
import { RefusalText } from "../shell/sheet.tsx";
import { refresh, useSyncState } from "../sync/refresh.ts";

/** The server the phone is signed in to: its address and how they stand. */
export function ServerScreen() {
  const { t } = useTranslation("server");
  return (
    <>
      <Stack.Screen options={{ title: t("title") }} />
      <FormPage>
        <AddressCard />
        <Facts />
      </FormPage>
    </>
  );
}

function AddressCard() {
  const { t } = useTranslation(["server", "connect", "common"]);
  const current = useSession().server ?? "";
  const [address, setAddress] = useState(current);

  const trimmed = address.trim();
  const unchanged =
    trimmed === "" || serverOrigin(trimmed) === serverOrigin(current);

  const save = useMutation({
    mutationFn: async (next: string): Promise<VerifySameServerResult> => {
      const { token, user } = getSession();
      const result = await verifySameServer(next, token, user?.id ?? null);
      const active = getSession();
      if (result.ok && active.token === token && active.user?.id === user?.id) {
        changeServer(result.origin);
        setAddress(result.origin);
        void refresh();
      }
      return result;
    },
  });

  const failure = save.data && !save.data.ok ? save.data : null;
  const refusal = failure
    ? failure.problem === "expired"
      ? t("expired")
      : failure.problem === "differentServer"
        ? t("differentServer")
        : failure.problem === "needsSetup"
          ? t("needsSetup")
          : failure.problem === "unreachable"
            ? `${t("connect:problems.unreachable")}\n${
                failure.reason ??
                t("connect:problems.noAnswer", { seconds: checkTimeoutSeconds })
              }`
            : t(`connect:problems.${failure.problem}`)
    : null;

  const submit = () => {
    if (!unchanged && !save.isPending) save.mutate(trimmed);
  };

  return (
    <FormCard intro={t("intro")}>
      <Field
        label={t("connect:address")}
        value={address}
        onChangeText={(value) => {
          setAddress(value);
          save.reset();
        }}
        placeholder={t("connect:addressPlaceholder")}
        editable={!save.isPending}
        keyboardType="url"
        textContentType="URL"
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="done"
        onSubmitEditing={submit}
      />
      <PlainHttpNote origin={current} />
      <RefusalText message={refusal} />
      {save.data?.ok && <Saved text={t("saved")} />}
      <PrimaryButton
        label={t("common:form.save")}
        busy={save.isPending}
        disabled={unchanged}
        onPress={submit}
      />
    </FormCard>
  );
}

/** When the phone last got the library, and what a bug report asks for. */
function Facts() {
  const { t } = useTranslation("server");
  const format = useFormat();
  const server = useSession().server ?? "";
  const { syncedAt } = useSyncState();
  const check = useQuery({
    queryKey: ["server-version", server],
    queryFn: () => checkServer(server),
  });
  const serverVersion = check.data?.found ? check.data.version : null;

  return (
    <Rows>
      <Fact
        name={t("lastRefreshed")}
        value={syncedAt === null ? null : format.dateTime(syncedAt)}
        first
      />
      <Fact name={t("serverVersion")} value={serverVersion} />
      <Fact
        name={t("appVersion")}
        value={Constants.expoConfig?.version ?? null}
      />
    </Rows>
  );
}

function Fact({
  name,
  value,
  first = false,
}: {
  name: string;
  value: string | null;
  first?: boolean;
}) {
  const rowStyles = useThemed(rowStylesThemed);
  const styles = useThemed(themedStyles);
  return (
    <View accessible style={[styles.fact, !first && rowStyles.rowLine]}>
      <Text style={styles.name}>{name}</Text>
      <Text style={styles.value}>{value ?? "–"}</Text>
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    fact: {
      flexDirection: "row",
      justifyContent: "space-between",
      gap: 12,
      minHeight: 48,
      alignItems: "center",
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    name: { fontSize: 15, lineHeight: 20, color: colors.ink },
    value: {
      flexShrink: 1,
      fontSize: 15,
      lineHeight: 20,
      color: colors.inkMuted,
      textAlign: "right",
    },
  }),
);

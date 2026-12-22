import { useMutation } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { serverOrigin } from "../../data/server-address.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { sectionTitleStyle } from "../books/section.tsx";
import {
  checkTimeoutSeconds,
  type VerifySameServerResult,
  verifySameServer,
} from "../connect/server.ts";
import { callServer, errorCode, useErrorMessage } from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { changeServer, getSession, useSession } from "../session/session.ts";
import { AlertText } from "../shell/announce.tsx";
import { Field, PrimaryButton } from "../shell/form-controls.tsx";
import { readableColumn } from "../shell/layout.ts";
import { RefusalText } from "../shell/sheet.tsx";
import { refresh, useServerReachable } from "../sync/refresh.ts";
import { updateSession } from "./auth-call.ts";

/**
 * Your name and password, as the web's account page, and the server the
 * phone is signed in to.
 */
export function AccountScreen() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("account");
  const reachable = useServerReachable();
  // Whenever the keyboard's frame changes, which iOS also reports as the app
  // comes back to the front, automaticallyAdjustKeyboardInsets scrolls to at
  // least 0, which is under the title bar. Not limited while the page is above
  // that; further down, the limit takes it back to its end as the keyboard
  // closes.
  const [aboveZero, setAboveZero] = useState(true);

  return (
    <>
      <Stack.Screen options={{ title: t("title") }} />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        automaticallyAdjustKeyboardInsets
        scrollToOverflowEnabled={aboveZero}
        onScroll={(event) =>
          setAboveZero(event.nativeEvent.contentOffset.y < 0)
        }
        scrollEventThrottle={16}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        <Text style={styles.subtitle}>{t("subtitle")}</Text>
        <ServerCard />
        <NameCard reachable={reachable} />
        <PasswordCard reachable={reachable} />
        {!reachable && <NeedsServerHint />}
      </ScrollView>
    </>
  );
}

function Card({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: string;
  children: ReactNode;
}) {
  const sectionTitle = useThemed(sectionTitleStyle);
  const styles = useThemed(themedStyles);
  return (
    <View style={styles.card}>
      <View style={styles.heading}>
        <Text style={sectionTitle} accessibilityRole="header">
          {title}
        </Text>
        {intro && <Text style={styles.intro}>{intro}</Text>}
      </View>
      {children}
    </View>
  );
}

function Saved({ text }: { text: string }) {
  const styles = useThemed(themedStyles);
  return <AlertText style={styles.saved}>{text}</AlertText>;
}

function ServerCard() {
  const { t } = useTranslation(["account", "connect", "common"]);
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
    <Card title={t("serverTitle")} intro={t("serverIntro")}>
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
      <RefusalText message={refusal} />
      {save.data?.ok && <Saved text={t("serverSaved")} />}
      <PrimaryButton
        label={t("common:form.save")}
        busy={save.isPending}
        disabled={unchanged}
        onPress={submit}
      />
    </Card>
  );
}

function NameCard({ reachable }: { reachable: boolean }) {
  const { t } = useTranslation(["account", "common"]);
  const errorMessage = useErrorMessage();
  const current = useSession().user?.name ?? "";
  const [name, setName] = useState(current);

  const rename = useMutation({
    mutationFn: async (next: string) => {
      await callServer((api) => api.account.$patch({ json: { name: next } }));
      updateSession({ name: next });
    },
  });

  return (
    <Card title={t("nameTitle")}>
      <Field
        label={t("common:form.name")}
        value={name}
        onChangeText={(value) => {
          setName(value);
          rename.reset();
        }}
        maxLength={100}
        autoComplete="name"
      />
      <RefusalText message={rename.error ? errorMessage(rename.error) : null} />
      {rename.isSuccess && <Saved text={t("nameSaved")} />}
      <PrimaryButton
        label={t("common:form.save")}
        busy={rename.isPending}
        disabled={!name.trim() || !reachable}
        onPress={() => rename.mutate(name.trim())}
      />
    </Card>
  );
}

function PasswordCard({ reachable }: { reachable: boolean }) {
  const { t } = useTranslation(["account", "common"]);
  const errorMessage = useErrorMessage();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const change = useMutation({
    mutationFn: async () => {
      // Changing the password ends the other sessions; the server answers
      // with the token of a fresh one for this phone.
      const { token } = await callServer((api) =>
        api.account.password.$put({
          json: { currentPassword, newPassword, token: true },
        }),
      );
      updateSession({ token });
    },
    onSuccess: () => {
      setCurrentPassword("");
      setNewPassword("");
    },
  });

  return (
    <Card title={t("passwordTitle")} intro={t("passwordIntro")}>
      <Field
        label={t("currentPassword")}
        value={currentPassword}
        onChangeText={(value) => {
          setCurrentPassword(value);
          change.reset();
        }}
        secureTextEntry
        textContentType="password"
        autoComplete="current-password"
      />
      <Field
        label={t("newPassword")}
        hint={t("common:form.passwordHint")}
        value={newPassword}
        onChangeText={(value) => {
          setNewPassword(value);
          change.reset();
        }}
        secureTextEntry
        maxLength={128}
        textContentType="newPassword"
        autoComplete="new-password"
      />
      <RefusalText
        message={
          change.error
            ? errorCode(change.error) === "wrong_password"
              ? t("wrongPassword")
              : errorMessage(change.error)
            : null
        }
      />
      {change.isSuccess && <Saved text={t("passwordSaved")} />}
      <PrimaryButton
        label={t("common:form.save")}
        busy={change.isPending}
        disabled={!currentPassword || newPassword.length < 8 || !reachable}
        onPress={() => change.mutate()}
      />
    </Card>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: { ...readableColumn, padding: 16, paddingBottom: 32, gap: 16 },
    subtitle: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    card: {
      gap: 14,
      padding: 16,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      backgroundColor: colors.surface,
    },
    heading: { gap: 4 },
    intro: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    saved: { fontSize: 14, lineHeight: 20, color: colors.ink },
  }),
);

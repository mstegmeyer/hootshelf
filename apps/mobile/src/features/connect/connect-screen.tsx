import { type RefObject, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Image,
  ScrollView,
  StyleSheet,
  Text,
  type TextInputInstance,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, fonts } from "../../theme.ts";
import { DemoAccounts } from "../demo/demo-accounts.tsx";
import {
  hasUnsent,
  unsent,
  useConfirmSignOut,
} from "../session/confirm-sign-out.ts";
import {
  endServerSession,
  getSession,
  replacesCopy,
  signedIn,
  useSession,
} from "../session/session.ts";
import { readableColumn } from "../shell/layout.ts";
import { Field, PrimaryButton } from "./form-controls.tsx";
import {
  checkServer,
  checkTimeoutSeconds,
  type ServerCheck,
  type SignInResult,
  setUp,
  signIn,
} from "./server.ts";

type Check = { input: string; result: ServerCheck | "checking" };
type Found = Extract<ServerCheck, { found: true }>;

async function startCheck(
  input: string,
  setCheck: (update: (previous?: Check) => Check | undefined) => void,
) {
  setCheck(() => ({ input, result: "checking" }));
  const result = await checkServer(input);
  setCheck((previous) =>
    previous?.input === input ? { input, result } : previous,
  );
}

/** Follows docs/design/AppConnect.dc.html. */
export function ConnectScreen() {
  const { t } = useTranslation(["connect", "common", "sync"]);
  const insets = useSafeAreaInsets();
  const { token, user } = useSession();
  const [storedServer] = useState(() => getSession().server ?? "");
  const [address, setAddress] = useState(storedServer);
  const [check, setCheck] = useState<Check>();
  const firstField = useRef<TextInputInstance>(null);

  // The address of the last session is checked right away, so signing in
  // again needs no extra step.
  useEffect(() => {
    if (storedServer) startCheck(storedServer, setCheck);
  }, [storedServer]);

  // A result for an address that has been edited since does not count.
  const current = check?.input === address ? check.result : undefined;
  const found = current !== "checking" && current?.found ? current : undefined;

  const connect = () => {
    if (found) firstField.current?.focus();
    else startCheck(address, setCheck);
  };

  return (
    // Padded rather than inset, so that nothing scrolls under the status bar.
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + 34 },
        ]}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        <View style={styles.logo}>
          <Image
            source={require("../../../assets/icon.png")}
            style={styles.mark}
            accessibilityIgnoresInvertColors
          />
          <Text style={styles.appName}>{t("common:appName")}</Text>
        </View>
        <View style={styles.heading}>
          <Text style={styles.title} accessibilityRole="header">
            {t("title")}
          </Text>
          <Text style={styles.intro}>{t("intro")}</Text>
          {user !== null && token === null && (
            <Text style={styles.expired}>{t("sync:expired")}</Text>
          )}
        </View>
        <View style={styles.addressGroup}>
          <Field
            label={t("address")}
            value={address}
            onChangeText={setAddress}
            placeholder={t("addressPlaceholder")}
            keyboardType="url"
            textContentType="URL"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType={found ? "next" : "go"}
            submitBehavior={found ? "submit" : "blurAndSubmit"}
            onSubmitEditing={connect}
          />
          <Status check={current} />
        </View>
        {found === undefined ? (
          <PrimaryButton
            label={
              current !== undefined && current !== "checking"
                ? t("tryAgain")
                : t("connect")
            }
            busy={current === "checking"}
            disabled={address.trim() === ""}
            onPress={connect}
          />
        ) : found.setupRequired ? (
          <SetupForm server={found} firstField={firstField} />
        ) : (
          <SignInForm server={found} firstField={firstField} />
        )}
      </ScrollView>
    </View>
  );
}

function Status({ check }: { check: Check["result"] | undefined }) {
  const { t } = useTranslation("connect");
  if (check === undefined || check === "checking") return null;
  if (check.found) {
    return (
      <View style={styles.found}>
        <View style={styles.checkMark} />
        <Text style={styles.foundText}>
          {t("found", { version: check.version })}
        </Text>
      </View>
    );
  }
  const reason =
    check.problem === "unreachable"
      ? (check.reason ??
        t("problems.noAnswer", { seconds: checkTimeoutSeconds }))
      : undefined;
  return (
    <Text style={styles.problem} accessibilityRole="alert">
      {t(`problems.${check.problem}`)}
      {reason && `\n${reason}`}
    </Text>
  );
}

function useStartSession(server: Found) {
  const { t } = useTranslation(["auth", "common"]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const confirmSignOut = useConfirmSignOut();

  const start = async (request: () => Promise<SignInResult>) => {
    setBusy(true);
    setError(undefined);
    const result = await request();
    setBusy(false);
    if (result.ok) {
      // Changes of the person before that never reached the server would go
      // with their copy of the library, so they are only dropped on request.
      const previous = getSession().user;
      const lost = unsent();
      if (
        previous !== null &&
        hasUnsent(lost) &&
        replacesCopy(server.origin, result.user) &&
        !(await confirmSignOut(previous.name, lost))
      ) {
        endServerSession(server.origin, result.token);
        return;
      }
      signedIn(server.origin, result.token, result.user);
    } else {
      setError(
        {
          invalid: t("auth:login.invalid"),
          network: t("common:errors.network"),
          failed: t("common:errors.generic"),
        }[result.error],
      );
    }
  };
  return { busy, error, start };
}

type FormProps = {
  server: Found;
  firstField: RefObject<TextInputInstance | null>;
};

function SignInForm({ server, firstField }: FormProps) {
  const { t } = useTranslation(["auth", "common"]);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const passwordField = useRef<TextInputInstance>(null);
  const { busy, error, start } = useStartSession(server);
  const complete = email.trim() !== "" && password !== "";
  const submit = () => {
    if (complete) start(() => signIn(server.origin, email.trim(), password));
  };

  return (
    <>
      <Field
        ref={firstField}
        label={t("common:form.email")}
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        textContentType="username"
        autoComplete="username"
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => passwordField.current?.focus()}
      />
      <Field
        ref={passwordField}
        label={t("common:form.password")}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        textContentType="password"
        autoComplete="current-password"
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      {error && (
        <Text style={styles.problem} accessibilityRole="alert">
          {error}
        </Text>
      )}
      <PrimaryButton
        label={t("login.submit")}
        busy={busy}
        disabled={!complete}
        onPress={submit}
      />
      {server.demo && (
        <DemoAccounts
          demo={server.demo}
          disabled={busy}
          onSignIn={(demoEmail, demoPassword) =>
            start(() => signIn(server.origin, demoEmail, demoPassword))
          }
        />
      )}
    </>
  );
}

// The web's setup form asks for at least as many characters.
const minPasswordLength = 8;

function SetupForm({ server, firstField }: FormProps) {
  const { t } = useTranslation(["auth", "common"]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const emailField = useRef<TextInputInstance>(null);
  const passwordField = useRef<TextInputInstance>(null);
  const { busy, error, start } = useStartSession(server);
  const complete =
    name.trim() !== "" &&
    email.trim() !== "" &&
    password.length >= minPasswordLength;
  const submit = () => {
    if (complete) {
      start(() =>
        setUp(server.origin, {
          name: name.trim(),
          email: email.trim(),
          password,
        }),
      );
    }
  };

  return (
    <>
      <Text style={styles.intro}>{t("setup.intro")}</Text>
      <Field
        ref={firstField}
        label={t("common:form.name")}
        value={name}
        onChangeText={setName}
        textContentType="name"
        autoComplete="name"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => emailField.current?.focus()}
      />
      <Field
        ref={emailField}
        label={t("common:form.email")}
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        textContentType="username"
        autoComplete="email"
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => passwordField.current?.focus()}
      />
      <Field
        ref={passwordField}
        label={t("common:form.password")}
        hint={t("common:form.passwordHint")}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        textContentType="newPassword"
        autoComplete="new-password"
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      {error && (
        <Text style={styles.problem} accessibilityRole="alert">
          {error}
        </Text>
      )}
      <PrimaryButton
        label={t("setup.submit")}
        busy={busy}
        disabled={!complete}
        onPress={submit}
      />
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.ground },
  content: {
    ...readableColumn,
    paddingTop: 42,
    paddingHorizontal: 24,
    gap: 20,
  },
  logo: { flexDirection: "row", alignItems: "center", gap: 10 },
  mark: { width: 28, height: 28, borderRadius: 6 },
  appName: {
    fontFamily: fonts.title,
    fontSize: 18,
    lineHeight: 24,
    color: colors.ink,
  },
  heading: { marginTop: 12, gap: 8 },
  title: {
    fontFamily: fonts.title,
    fontSize: 28,
    lineHeight: 34,
    color: colors.ink,
  },
  intro: { fontSize: 15, lineHeight: 22, color: colors.inkMuted },
  expired: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: "500",
    color: colors.ink,
  },
  addressGroup: { gap: 8 },
  found: { flexDirection: "row", alignItems: "center", gap: 8 },
  checkMark: {
    width: 7,
    height: 12,
    marginHorizontal: 4,
    marginTop: -4,
    borderRightWidth: 2.5,
    borderBottomWidth: 2.5,
    borderColor: colors.accent,
    transform: [{ rotate: "45deg" }],
  },
  foundText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "500",
    color: colors.accent,
  },
  problem: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "500",
    color: colors.danger,
  },
});

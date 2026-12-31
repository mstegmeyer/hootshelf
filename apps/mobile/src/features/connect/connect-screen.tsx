import { useLocalSearchParams } from "expo-router";
import {
  type Dispatch,
  type RefObject,
  type SetStateAction,
  useEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import {
  Alert,
  Image,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  type TextInputInstance,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  type ConnectDetails,
  connectDetails,
  replacesServer,
} from "../../data/connect-link.ts";
import { themed, useThemed } from "../../use-colors.ts";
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
import { AlertText } from "../shell/announce.tsx";
import {
  Field,
  PrimaryButton,
  SecondaryButton,
} from "../shell/form-controls.tsx";
import { readableColumn } from "../shell/layout.ts";
import { titleFont } from "../shell/title-font.ts";
import { PlainHttpNote } from "./plain-http-note.tsx";
import { ScanConnectCode } from "./scan-connect-code.tsx";
import {
  checkServer,
  checkTimeoutSeconds,
  type ServerCheck,
  type SignInResult,
  signIn,
} from "./server.ts";

type Check = { input: string; result: ServerCheck | "checking" };
type Found = Extract<ServerCheck, { found: true }>;

async function startCheck(
  input: string,
  setCheck: (update: (previous?: Check) => Check | undefined) => void,
  setAddress?: Dispatch<SetStateAction<string>>,
) {
  setCheck(() => ({ input, result: "checking" }));
  const result = await checkServer(input);
  // The field shows the address that worked, e.g. with http:// added.
  const shown = result.found ? result.origin : input;
  setCheck((previous) =>
    previous?.input === input ? { input: shown, result } : previous,
  );
  if (shown !== input) {
    setAddress?.((typed) => (typed === input ? shown : typed));
  }
}

export function ConnectScreen() {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["connect", "common", "sync"]);
  const insets = useSafeAreaInsets();
  const { token, user } = useSession();
  const [storedServer] = useState(() => getSession().server ?? "");
  const [address, setAddress] = useState(storedServer);
  const [check, setCheck] = useState<Check>();
  const firstField = useRef<TextInputInstance>(null);
  const [scanning, setScanning] = useState(false);
  const [email, setEmail] = useState("");

  // A connect link opened from the phone's camera app arrives as parameters.
  const params = useLocalSearchParams<{ server?: string; email?: string }>();
  const link = connectDetails(params.server, params.email);
  const linkServer = link?.server;
  const linkEmail = link?.email;
  // The link the screen opened with: only that one decides the start check.
  const [openingLink] = useState(() => link);

  const applyDetails = (details: ConnectDetails) => {
    setEmail(details.email);
    setAddress(details.server);
    startCheck(details.server, setCheck, setAddress);
  };
  const applyOrAsk = (details: ConnectDetails) => {
    setScanning(false);
    if (!replacesServer(storedServer, details)) return applyDetails(details);
    Alert.alert(
      t("otherServer.title"),
      t("otherServer.text", { server: details.server, current: storedServer }),
      [
        { text: t("common:form.cancel"), style: "cancel" },
        { text: t("connect"), onPress: () => applyDetails(details) },
      ],
    );
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs for a new link only
  useEffect(() => {
    if (linkServer !== undefined) {
      applyOrAsk({ server: linkServer, email: linkEmail ?? "" });
    }
  }, [linkServer, linkEmail]);

  // The address of the last session is checked right away, so signing in
  // again needs no extra step. When a connect link for that server, or the
  // first one, opened the screen, it is checked above instead.
  useEffect(() => {
    if (storedServer === "") return;
    if (openingLink === undefined || replacesServer(storedServer, openingLink))
      startCheck(storedServer, setCheck, setAddress);
  }, [storedServer, openingLink]);

  // A result for an address that has been edited since does not count.
  const current = check?.input === address ? check.result : undefined;
  const found = current !== "checking" && current?.found ? current : undefined;
  // Only an address nothing answered is worth trying again: any other
  // problem means the address itself has to change.
  const unreachable =
    current !== undefined &&
    current !== "checking" &&
    !current.found &&
    current.problem === "unreachable";

  const signInServer = found?.setupRequired ? undefined : found;

  const connect = () => {
    if (signInServer) firstField.current?.focus();
    else startCheck(address, setCheck, setAddress);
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
          {user !== null && token === null && address === storedServer && (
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
          {found && <PlainHttpNote origin={found.origin} />}
        </View>
        {scanning ? (
          <ScanConnectCode
            onFound={applyOrAsk}
            onCancel={() => setScanning(false)}
          />
        ) : found === undefined ? (
          <PrimaryButton
            label={unreachable ? t("tryAgain") : t("connect")}
            busy={current === "checking"}
            disabled={address.trim() === ""}
            onPress={connect}
          />
        ) : found.setupRequired ? (
          <SetupInBrowser
            server={found}
            onCheckAgain={() => startCheck(address, setCheck, setAddress)}
          />
        ) : null}
        {!scanning && !found?.setupRequired && (
          <SignInForm
            server={signInServer}
            firstField={firstField}
            email={email}
            onEmailChange={setEmail}
          />
        )}
        {!scanning && found === undefined && (
          <SecondaryButton
            label={t("scanQr")}
            onPress={() => setScanning(true)}
          />
        )}
      </ScrollView>
    </View>
  );
}

function Status({ check }: { check: Check["result"] | undefined }) {
  const styles = useThemed(themedStyles);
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
    <AlertText style={styles.problem}>
      {[t(`problems.${check.problem}`), reason].filter(Boolean).join("\n")}
    </AlertText>
  );
}

function useStartSession() {
  const { t } = useTranslation(["auth", "common"]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const confirmSignOut = useConfirmSignOut();

  const start = async (server: Found, request: () => Promise<SignInResult>) => {
    setBusy(true);
    setError(undefined);
    const result = await request();
    setBusy(false);
    if (result.ok) {
      // Changes of the person before that never reached the server would go
      // with their copy of the library, so they are only dropped on request.
      const previous = getSession().user;
      const lost = await unsent();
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
  server: Found | undefined;
  firstField: RefObject<TextInputInstance | null>;
  email: string;
  onEmailChange: (email: string) => void;
};

function SignInForm({ server, firstField, email, onEmailChange }: FormProps) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["auth", "common"]);
  const [password, setPassword] = useState("");
  const passwordField = useRef<TextInputInstance>(null);
  const { busy, error, start } = useStartSession();
  const origin = server?.origin;
  // A password typed for one server never goes to another.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs for another server
  useEffect(() => setPassword(""), [origin]);
  const disabled = server === undefined;
  const complete = !disabled && email.trim() !== "" && password !== "";
  // The fields wait for the server; once it is found, the person goes on
  // where nothing is filled in yet (an e-mail from a scanned code is).
  const emailFilled = useRef(email !== "");
  emailFilled.current = email !== "";
  // Deferred a frame: a field that was just enabled refuses focus before.
  useEffect(() => {
    if (disabled) return;
    const frame = requestAnimationFrame(() => {
      (emailFilled.current ? passwordField : firstField).current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [disabled, firstField]);
  const submit = () => {
    if (server && complete) {
      start(server, () => signIn(server.origin, email.trim(), password));
    }
  };

  return (
    <>
      <Field
        ref={firstField}
        label={t("common:form.email")}
        disabled={disabled}
        value={email}
        onChangeText={onEmailChange}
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
        disabled={disabled}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        textContentType="password"
        autoComplete="current-password"
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      {error && <AlertText style={styles.problem}>{error}</AlertText>}
      <PrimaryButton
        label={t("login.submit")}
        busy={busy}
        disabled={!complete}
        onPress={submit}
      />
      {/* A household server sends no emails: an admin resets passwords. */}
      <Text style={styles.forgot}>{t("login.forgot")}</Text>
      {server?.demo && (
        <DemoAccounts
          demo={server.demo}
          disabled={busy}
          onSignIn={(demoEmail, demoPassword) =>
            start(server, () => signIn(server.origin, demoEmail, demoPassword))
          }
        />
      )}
    </>
  );
}

/**
 * The app creates no accounts, so the first admin is created on the server's
 * own web page. An app that creates accounts must also delete them (App Store
 * Review Guideline 5.1.1(v)).
 */
function SetupInBrowser({
  server,
  onCheckAgain,
}: {
  server: Found;
  onCheckAgain: () => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("connect");
  return (
    <>
      <Text style={styles.intro}>{t("setupInBrowser")}</Text>
      <PrimaryButton
        label={t("openInBrowser")}
        onPress={() => Linking.openURL(server.origin)}
      />
      <SecondaryButton label={t("checkAgain")} onPress={onCheckAgain} />
    </>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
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
      ...titleFont,
      fontSize: 18,
      lineHeight: 24,
      color: colors.ink,
    },
    heading: { marginTop: 12, gap: 8 },
    title: {
      ...titleFont,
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
    forgot: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
  }),
);

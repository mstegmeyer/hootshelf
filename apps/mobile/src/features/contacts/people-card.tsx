import { router } from "expo-router";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { type HostInstance, StyleSheet, Text, View } from "react-native";
import { type ContactItem, listContacts } from "../../data/contacts.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { sectionTitleStyle } from "../books/section.tsx";
import { callServer, errorCode, useErrorMessage } from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { showActionMenu } from "../shell/action-menu";
import { RowButton } from "../shell/form-controls.tsx";
import { HeldRow } from "../shell/held-row.tsx";
import { MoreButton } from "../shell/more-button.tsx";
import { showSnackbar } from "../shell/snackbar.tsx";
import { type HeldKey, useHeld } from "../sync/held.ts";
import { refreshCopy, useServerReachable } from "../sync/refresh.ts";

/** The "People" card of the Loans page: everyone lent to or borrowed from. */
export function PeopleCard() {
  const sectionTitle = useThemed(sectionTitleStyle);
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("contacts");
  const contacts = useLocalData(listContacts);
  const reachable = useServerReachable();

  return (
    <View style={styles.card}>
      <Text style={sectionTitle} accessibilityRole="header">
        {t("title")}
      </Text>
      {contacts.length === 0 ? (
        <Text style={styles.name}>{t("none")}</Text>
      ) : (
        <View style={styles.people}>
          {contacts.map((contact) => (
            <Person key={contact.id} contact={contact} />
          ))}
        </View>
      )}
      <RowButton
        label={t("add")}
        disabled={!reachable}
        onPress={() => router.push("/person")}
      />
      {!reachable && <NeedsServerHint />}
    </View>
  );
}

function Person({ contact }: { contact: ContactItem }) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["contacts", "sync", "common"]);
  const reachable = useServerReachable();
  const errorMessage = useErrorMessage();
  const { hold } = useHeld();
  const held: HeldKey = `contact:${contact.id}`;
  const name = useRef<HostInstance>(null);
  const lentYou = { count: contact.borrowed };
  const summary =
    contact.lent > 0
      ? [
          t("has", { count: contact.lent }),
          contact.borrowed > 0 && t("lentYou", lentYou),
        ]
          .filter(Boolean)
          .join(" · ")
      : contact.borrowed > 0
        ? t("onlyLentYou", lentYou)
        : t("noLoans");

  const remove = () => {
    if (contact.lastLoanOn) {
      showSnackbar({
        message: t("inUse", { name: contact.name }),
        tone: "error",
      });
      return;
    }
    hold({
      keys: [held],
      name: contact.name,
      send: () =>
        callServer((api) =>
          api.contacts[":id"].$delete({ param: { id: contact.id } }),
        ),
      refresh: refreshCopy,
      errorMessage: (error) =>
        errorCode(error) === "contact_has_loans"
          ? t("hasLoans")
          : errorMessage(error),
    });
  };

  const openMenu = () =>
    showActionMenu({
      title: contact.name,
      message: reachable ? undefined : t("sync:needsServer"),
      cancel: t("common:form.cancel"),
      actions: [
        {
          label: t("rename"),
          disabled: !reachable,
          onPress: () =>
            router.push({ pathname: "/person", params: { id: contact.id } }),
        },
        {
          label: t("delete"),
          destructive: true,
          disabled: !reachable,
          onPress: remove,
        },
      ],
    });

  return (
    <HeldRow
      held={held}
      label={t("deleted", { name: contact.name })}
      nameRef={name}
      slimStyle={styles.person}
    >
      <View style={styles.person}>
        <View style={styles.avatar}>
          <Text style={styles.initial}>
            {contact.name.charAt(0).toUpperCase()}
          </Text>
        </View>
        <View style={styles.text}>
          <Text ref={name} style={styles.name} numberOfLines={1}>
            {contact.name}
          </Text>
          <Text style={styles.summary}>{summary}</Text>
        </View>
        <MoreButton
          label={t("menu", { name: contact.name })}
          onPress={openMenu}
        />
      </View>
    </HeldRow>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    card: {
      gap: 14,
      padding: 16,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      backgroundColor: colors.surface,
    },
    // The rows bring the card's gap along, so that nothing jumps when one closes.
    people: { marginVertical: -7 },
    person: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingVertical: 7,
    },
    avatar: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: colors.chip,
      alignItems: "center",
      justifyContent: "center",
    },
    initial: { fontSize: 14, fontWeight: "600", color: colors.ink },
    text: { flex: 1 },
    name: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: "600",
      color: colors.ink,
    },
    summary: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  }),
);

import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import { type ContactItem, listContacts } from "../../data/contacts.ts";
import { colors } from "../../theme.ts";
import { useLocalData } from "../../use-local-data.ts";
import { sectionTitle } from "../books/section.tsx";

/** The "People" card of the Loans page: everyone lent to or borrowed from. */
export function PeopleCard() {
  const { t } = useTranslation("contacts");
  const contacts = useLocalData(listContacts);

  return (
    <View style={styles.card}>
      <Text style={sectionTitle} accessibilityRole="header">
        {t("title")}
      </Text>
      {contacts.length === 0 ? (
        <Text style={styles.name}>{t("none")}</Text>
      ) : (
        contacts.map((contact) => <Person key={contact.id} contact={contact} />)
      )}
      <Text style={styles.explain}>{t("explain")}</Text>
    </View>
  );
}

function Person({ contact }: { contact: ContactItem }) {
  const { t } = useTranslation("contacts");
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

  return (
    <View style={styles.person}>
      <View style={styles.avatar}>
        <Text style={styles.initial}>
          {contact.name.charAt(0).toUpperCase()}
        </Text>
      </View>
      <View style={styles.text}>
        <Text style={styles.name} numberOfLines={1}>
          {contact.name}
        </Text>
        <Text style={styles.summary}>{summary}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  person: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#e6e9e3",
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
  explain: { fontSize: 13, lineHeight: 20, color: colors.inkMuted },
});

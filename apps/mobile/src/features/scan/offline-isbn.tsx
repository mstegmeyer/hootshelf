import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import { getBook } from "../../data/library.ts";
import { keepToAdd } from "../../data/to-add.ts";
import { localDb } from "../../local-db.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { type AddBookFlow, rememberLocation } from "../books/add-book-flow.ts";
import { KnownBook } from "../books/add-question.tsx";
import { reportMessage } from "../books/added.ts";
import { OwnershipFields } from "../books/ownership.tsx";
import { AlertText } from "../shell/announce.tsx";
import { PrimaryButton } from "../shell/form-controls.tsx";
import { RefusalText } from "../shell/sheet.tsx";
import { toDestination } from "./destination.ts";
import { type CardParts, stackedCard } from "./scanner-sheet.tsx";

/** A scanned book the phone's copy knows, with where its copies are. */
export function KnownOffline({ bookId }: { bookId: string }) {
  const { t } = useTranslation("books");
  const owned = useLocalData(
    (db) => (getBook(db, bookId)?.copies.length ?? 0) > 0,
  );
  return (
    <KnownBook
      bookId={bookId}
      title={owned ? t("duplicate.title") : undefined}
    />
  );
}

/** Where an ISBN the phone does not know goes, kept on the "To add" list. */
export function KeepForLater({
  isbn13,
  flow,
  keepLabel,
  onDone,
  layout = stackedCard,
  children,
}: {
  isbn13: string;
  flow: AddBookFlow;
  keepLabel: string;
  onDone: () => void;
  layout?: (parts: CardParts) => ReactNode;
  /** The other actions, under the keep button. */
  children?: ReactNode;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["scan", "books"]);
  const keep = () => {
    if (!flow.ready()) return;
    keepToAdd(localDb, {
      isbn13,
      destination: toDestination(flow.ownership),
      scannedAt: Date.now(),
    });
    rememberLocation(flow.ownership.locationId);
    reportMessage(t("offline.kept", { isbn: isbn13 }));
    onDone();
  };

  return layout({
    body: (
      <>
        <View style={styles.problem}>
          <Text style={styles.isbn}>{t("offline.isbn", { isbn: isbn13 })}</Text>
          <AlertText style={styles.text}>{t("offline.unknown")}</AlertText>
        </View>
        <OwnershipFields value={flow.ownership} onChange={flow.setOwnership} />
      </>
    ),
    submit: (
      <>
        <RefusalText
          message={flow.personMissing ? t("books:add.choosePerson") : null}
        />
        <PrimaryButton label={keepLabel} onPress={keep} />
      </>
    ),
    actions: children,
  });
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    problem: { gap: 6 },
    isbn: {
      fontSize: 16,
      lineHeight: 22,
      fontWeight: "600",
      color: colors.ink,
      fontVariant: ["tabular-nums"],
    },
    text: { fontSize: 14, lineHeight: 20, color: colors.ink },
  }),
);

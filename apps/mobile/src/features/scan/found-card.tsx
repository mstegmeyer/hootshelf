import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import {
  type AddBookFlow,
  type Candidate,
  fromCandidate,
  useBookErrorMessage,
} from "../books/add-book-flow.ts";
import { ScannedBook } from "../books/candidate.tsx";
import { OwnershipFields } from "../books/ownership.tsx";
import { PrimaryButton } from "../connect/form-controls.tsx";
import { GenreRow } from "../genres/genre-row.tsx";
import { RefusalText } from "../shell/sheet.tsx";

/**
 * The book a lookup found with the genre guess, where it goes and the button
 * that adds it, as the scan board's card. A book the library has already
 * keeps its genre, so there is none to choose.
 */
export function FoundCard({
  candidate,
  flow,
  genreId,
  onGenreChange,
  addLabel,
  children,
}: {
  candidate: Candidate;
  flow: AddBookFlow;
  genreId: string | null;
  onGenreChange: (genreId: string | null) => void;
  addLabel: string;
  /** The other actions, under the add button. */
  children: ReactNode;
}) {
  const { t } = useTranslation("books");
  const bookErrorMessage = useBookErrorMessage();
  return (
    <>
      <ScannedBook candidate={candidate} />
      {!candidate.bookId && (
        <GenreRow value={genreId} onChange={onGenreChange} />
      )}
      <OwnershipFields value={flow.ownership} onChange={flow.setOwnership} />
      <RefusalText
        message={flow.personMissing ? t("add.choosePerson") : null}
      />
      <RefusalText message={flow.error ? bookErrorMessage(flow.error) : null} />
      <PrimaryButton
        label={addLabel}
        busy={flow.isPending}
        onPress={() => flow.submit({ ...fromCandidate(candidate), genreId })}
      />
      <View style={styles.actions}>{children}</View>
    </>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: "row", justifyContent: "space-evenly", gap: 8 },
});

import {
  extraIsbns,
  hasReadingUnchanged,
  isbnMatchOf,
  matchesToChoose,
} from "@hootshelf/core";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import { themed, useThemed } from "../../use-colors.ts";
import {
  type AddBookFlow,
  type Candidate,
  fromCandidate,
  useBookErrorMessage,
} from "../books/add-book-flow.ts";
import { MatchesChoice } from "../books/add-question.tsx";
import { ScannedBook } from "../books/candidate.tsx";
import { useCoverChoice } from "../books/cover-choice.ts";
import { OwnershipFields } from "../books/ownership.tsx";
import { GenreRow } from "../genres/genre-row.tsx";
import { PrimaryButton } from "../shell/form-controls.tsx";
import { RefusalText } from "../shell/sheet.tsx";
import { type CardParts, stackedCard } from "./scanner-sheet.tsx";

/**
 * The book a lookup found with any matching books in the library, the genre
 * guess (when creating a new book), where it goes and the button that adds it,
 * as the scan board's card.
 */
export function FoundCard({
  candidate,
  flow,
  genreId,
  onGenreChange,
  addLabel,
  layout = stackedCard,
  children,
}: {
  candidate: Candidate;
  flow: AddBookFlow;
  genreId: string | null;
  onGenreChange: (genreId: string | null) => void;
  addLabel: string;
  layout?: (parts: CardParts) => ReactNode;
  /** The other actions, under the add button. */
  children: ReactNode;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("books");
  const bookErrorMessage = useBookErrorMessage();
  const choices = matchesToChoose(candidate.matches);
  const cover = useCoverChoice();
  const [selectedId, setSelectedId] = useState<string | null>(
    () => choices[0]?.book.id ?? null,
  );
  const selectedMatch =
    choices.find((match) => match.book.id === selectedId) ?? null;
  const isExactIsbn = isbnMatchOf(candidate.matches) !== null;
  const readingKept = hasReadingUnchanged(
    selectedMatch,
    flow.ownership,
    undefined,
  );
  const nothingToAdd =
    selectedMatch !== null &&
    readingKept &&
    extraIsbns(selectedMatch, candidate.isbn13) === null;

  const buttonLabel = !selectedMatch
    ? addLabel
    : isExactIsbn
      ? flow.ownership.kind === "library" && selectedMatch.copies.length > 0
        ? t("duplicate.addCopy")
        : t("duplicate.addToBook")
      : t("same.attach");

  return layout({
    heading: (
      <ScannedBook
        candidate={candidate}
        picked={selectedMatch ? undefined : cover.pickedFor(candidate)}
        onChooseCover={
          selectedMatch ? undefined : () => cover.choose(candidate)
        }
      />
    ),
    body: (
      <>
        {candidate.matches.length > 0 && (
          <MatchesChoice
            matches={candidate.matches}
            selectedId={selectedId}
            onSelect={setSelectedId}
            hasIsbn={candidate.isbn13 !== null}
          />
        )}
        {!selectedMatch && (
          <GenreRow value={genreId} onChange={onGenreChange} />
        )}
        <OwnershipFields value={flow.ownership} onChange={flow.setOwnership} />
      </>
    ),
    submit: (
      <>
        {readingKept && (
          <Text style={styles.muted}>{t("duplicate.readingUnchanged")}</Text>
        )}
        <RefusalText
          message={flow.personMissing ? t("add.choosePerson") : null}
        />
        <RefusalText
          message={flow.error ? bookErrorMessage(flow.error) : null}
        />
        <PrimaryButton
          label={buttonLabel}
          busy={flow.isPending}
          disabled={flow.isPending || nothingToAdd}
          onPress={() =>
            selectedMatch
              ? flow.addToMatch(selectedMatch, candidate.isbn13)
              : flow.create(
                  { ...fromCandidate(candidate), genreId },
                  cover.pickedFor(candidate),
                )
          }
        />
      </>
    ),
    actions: <View style={styles.actions}>{children}</View>,
  });
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    actions: { flexDirection: "row", justifyContent: "space-evenly", gap: 8 },
    muted: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
  }),
);

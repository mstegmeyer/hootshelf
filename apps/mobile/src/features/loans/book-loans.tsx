import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import { listLoans } from "../../data/loans.ts";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { Rows, rowStylesThemed, Section } from "../books/section.tsx";
import { TextButton } from "../shell/form-controls.tsx";

const atFirst = 3;

/** Who has had a book: nothing where it was never given back. */
export function BookLoans({ bookId }: { bookId: string }) {
  const styles = useThemed(themedStyles);
  const rowStyles = useThemed(rowStylesThemed);
  const { t } = useTranslation(["phone-people", "loans", "people"]);
  const format = useFormat();
  const loans = useLocalData((db) =>
    listLoans(db, "returned", { bookId }),
  ).items;
  const [showAll, setShowAll] = useState(false);
  if (loans.length === 0) return null;

  return (
    <Section title={t("history")}>
      <Rows>
        {(showAll ? loans : loans.slice(0, atFirst)).map((loan, index) => (
          <View
            key={loan.id}
            accessible
            style={[rowStyles.row, index > 0 && rowStyles.rowLine]}
          >
            <Text style={styles.line}>
              {[
                loan.direction === "lent"
                  ? loan.contact.name
                  : t("loans:borrowedFromName", { name: loan.contact.name }),
                t("loans:period", {
                  start: format.day(loan.startedOn),
                  end: format.day(loan.endedOn ?? loan.startedOn),
                }),
              ].join(", ")}
            </Text>
          </View>
        ))}
      </Rows>
      {!showAll && loans.length > atFirst && (
        <TextButton
          label={t("people:away.showAll", { count: loans.length })}
          onPress={() => setShowAll(true)}
        />
      )}
    </Section>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    line: { fontSize: 15, lineHeight: 20, color: colors.ink },
  }),
);

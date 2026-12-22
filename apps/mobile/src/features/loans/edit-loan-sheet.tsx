import { loanChanges } from "@hootshelf/core";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { type LoanItem, listLoans } from "../../data/loans.ts";
import { editLoan, type RefusalCode } from "../../data/queue.ts";
import { useLocalData } from "../../use-local-data.ts";
import {
  type PersonChoice,
  PersonPicker,
  useChosenName,
} from "../contacts/person-picker.tsx";
import { Field, PrimaryButton, TextButton } from "../shell/form-controls.tsx";
import {
  DateField,
  OptionalDateField,
  RefusalText,
  SheetContent,
} from "../shell/sheet.tsx";
import { saveChange } from "../sync/save-change.ts";
import { useLoanRefusal } from "./refusal.ts";
import { offerLoanReminders } from "./reminders.ts";

/**
 * "Edit loan": the person, dates, due day and note of a loan, as the web's
 * dialog. Saved offline too, through the queue.
 */
export function EditLoanSheet() {
  const { loanId } = useLocalSearchParams<{ loanId: string }>();
  const loan = useLocalData((db) =>
    (["lent", "borrowed", "returned"] as const)
      .flatMap((list) => listLoans(db, list).items)
      .find((item) => item.id === loanId),
  );
  return loan ? <EditLoanForm loan={loan} /> : null;
}

function EditLoanForm({ loan }: { loan: LoanItem }) {
  const { t } = useTranslation(["loans", "contacts", "common"]);
  const refusalMessage = useLoanRefusal("edit");
  // A sync may bring a newer loan while the sheet is open.
  const [opened] = useState(loan);
  const [person, setPerson] = useState<PersonChoice | null>({
    id: opened.contact.id,
  });
  const [startedOn, setStartedOn] = useState(opened.startedOn);
  const [endedOn, setEndedOn] = useState(opened.endedOn);
  const [dueOn, setDueOn] = useState(opened.dueOn);
  const [note, setNote] = useState(opened.note ?? "");
  const [refusal, setRefusal] = useState<RefusalCode | null>(null);
  const name = useChosenName(person);

  const changeStartedOn = (day: string) => {
    setStartedOn(day);
    setDueOn((due) => (due && due < day ? day : due));
  };

  const save = () => {
    if (!person || !name) return;
    const form = { contact: person, startedOn, endedOn, dueOn, note };
    const refused = saveChange((db, actor) =>
      editLoan(db, actor, {
        loanId: opened.id,
        ...loanChanges(opened, form),
      }),
    );
    if (refused) {
      setRefusal(refused);
      return;
    }
    router.back();
    if (dueOn !== opened.dueOn) void offerLoanReminders(dueOn);
  };

  return (
    <SheetContent
      title={t("edit.title")}
      subtitle={opened.book.title}
      footer={
        <>
          <RefusalText message={refusal && refusalMessage(refusal)} />
          <PrimaryButton
            label={t("edit.save")}
            disabled={!name}
            onPress={save}
          />
          <TextButton
            label={t("common:form.cancel")}
            onPress={() => router.back()}
          />
        </>
      }
    >
      <PersonPicker
        label={t("contacts:picker.label")}
        value={person}
        onChange={setPerson}
      />
      <DateField
        label={t("edit.startedOn")}
        value={startedOn}
        onChange={changeStartedOn}
        maximumDate={endedOn ?? undefined}
      />
      {endedOn && (
        <DateField
          label={t("edit.endedOn")}
          value={endedOn}
          onChange={setEndedOn}
          minimumDate={startedOn}
        />
      )}
      {!opened.endedOn && (
        <OptionalDateField
          label={t("edit.dueOn")}
          value={dueOn}
          onChange={setDueOn}
          minimumDate={startedOn}
          noneLabel={t("lend.noDueOn")}
          clearLabel={t("lend.removeDueOn")}
        />
      )}
      <Field
        label={t("edit.note")}
        value={note}
        onChangeText={setNote}
        maxLength={500}
      />
    </SheetContent>
  );
}

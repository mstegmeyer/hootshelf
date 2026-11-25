import { useMutation } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { type LoanItem, listLoans } from "../../data/loans.ts";
import { useLocalData } from "../../use-local-data.ts";
import { Field, PrimaryButton, TextButton } from "../connect/form-controls.tsx";
import {
  type PersonChoice,
  PersonPicker,
  useChosenName,
} from "../contacts/person-picker.tsx";
import { callServer, useErrorMessage } from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { DateField, RefusalText, SheetContent } from "../shell/sheet.tsx";
import { refresh, useServerReachable } from "../sync/refresh.ts";

/** "Edit loan": the person, dates and note of a loan, as the web's dialog. */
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
  const errorMessage = useErrorMessage();
  const reachable = useServerReachable();
  const [person, setPerson] = useState<PersonChoice | null>({
    id: loan.contact.id,
  });
  const [startedOn, setStartedOn] = useState(loan.startedOn);
  const [endedOn, setEndedOn] = useState(loan.endedOn);
  const [note, setNote] = useState(loan.note ?? "");
  const name = useChosenName(person);

  const save = useMutation({
    mutationFn: async () => {
      await callServer((api) =>
        api.loans[":id"].$patch({
          param: { id: loan.id },
          json: {
            contact: person ?? undefined,
            startedOn,
            endedOn: endedOn ?? undefined,
            note,
          },
        }),
      );
      await refresh();
    },
    onSuccess: () => router.back(),
  });

  return (
    <SheetContent
      title={t("edit.title")}
      subtitle={loan.book.title}
      footer={
        <>
          {!reachable && <NeedsServerHint />}
          <RefusalText message={save.error ? errorMessage(save.error) : null} />
          <PrimaryButton
            label={t("edit.save")}
            busy={save.isPending}
            disabled={!name || !reachable}
            onPress={() => save.mutate()}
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
        onChange={setStartedOn}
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
      <Field
        label={t("edit.note")}
        value={note}
        onChangeText={setNote}
        maxLength={500}
      />
    </SheetContent>
  );
}

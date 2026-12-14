import { toIsoDate } from "@hootshelf/core";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { getBook } from "../../data/library.ts";
import { lendCopy, type RefusalCode } from "../../data/queue.ts";
import { useLocalData } from "../../use-local-data.ts";
import { Field, PrimaryButton, TextButton } from "../connect/form-controls.tsx";
import {
  type PersonChoice,
  PersonPicker,
  useChosenName,
} from "../contacts/person-picker.tsx";
import { DateField, RefusalText, SheetContent } from "../shell/sheet.tsx";
import { saveChange } from "../sync/save-change.ts";
import { HouseholdNote } from "./household-note.tsx";
import { useLoanRefusal } from "./refusal.ts";

/** Lends one copy; follows docs/design/AppLend.dc.html and the web's lend dialog. */
export function LendSheet() {
  const { bookId, copyId } = useLocalSearchParams<{
    bookId: string;
    copyId: string;
  }>();
  const { t } = useTranslation(["loans", "books", "common"]);
  const refusalMessage = useLoanRefusal("lend");
  const book = useLocalData((db) => getBook(db, bookId));
  const [person, setPerson] = useState<PersonChoice | null>(null);
  const [startedOn, setStartedOn] = useState(() => toIsoDate(new Date()));
  const [note, setNote] = useState("");
  const [refusal, setRefusal] = useState<RefusalCode | null>(null);
  const name = useChosenName(person);
  const copy = book?.copies.find((c) => c.id === copyId);

  const lend = () => {
    if (!person || !name) return;
    const refused = saveChange((db, actor) =>
      lendCopy(db, actor, { copyId, contact: person, startedOn, note }),
    );
    if (refused) setRefusal(refused);
    else router.back();
  };

  return (
    <SheetContent
      title={t("lend.title")}
      subtitle={
        book
          ? `${book.title} · ${
              copy?.format
                ? t(`books:copies.formats.${copy.format}`)
                : t("books:copies.copy")
            }`
          : undefined
      }
      footer={
        <>
          <RefusalText message={refusal && refusalMessage(refusal)} />
          <PrimaryButton
            label={name ? t("lend.submitTo", { name }) : t("lend.submit")}
            disabled={!name}
            onPress={lend}
          />
          <TextButton
            label={t("common:form.cancel")}
            onPress={() => router.back()}
          />
        </>
      }
    >
      <HouseholdNote bookId={bookId} />
      <PersonPicker label={t("lend.to")} value={person} onChange={setPerson} />
      <DateField
        label={t("lend.lentOn")}
        value={startedOn}
        onChange={setStartedOn}
      />
      <Field
        label={t("lend.note")}
        value={note}
        onChangeText={setNote}
        maxLength={500}
      />
    </SheetContent>
  );
}

import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { listToAdd } from "../../data/to-add.ts";
import { useLocalData } from "../../use-local-data.ts";
import { Whose } from "../add/whose.tsx";
import type { Ownership } from "../books/ownership.tsx";
import { useChosenName } from "../contacts/person-picker.tsx";
import { PrimaryButton } from "../shell/form-controls.tsx";
import { RefusalText, SheetContent } from "../shell/sheet.tsx";
import { choosePlace, pileOwnership, usePileState } from "./pile-store.ts";

/** Whose the books of the pile are and where they go, all of them. */
export function PilePlaceSheet() {
  const { t } = useTranslation(["add", "books", "common"]);
  const params = useLocalSearchParams<{ missing?: string }>();
  const entries = useLocalData(listToAdd);
  const { ownership } = usePileState();
  // Kept here, so that a name is not trimmed while it is typed.
  const [value, setValue] = useState<Ownership>(() =>
    pileOwnership(ownership, entries),
  );
  const person = useChosenName(value.person);
  const missing =
    params.missing !== undefined && value.kind === "borrowed" && !person;

  return (
    <SheetContent
      title={t("books:add.thisBookIs")}
      footer={
        <PrimaryButton
          label={t("common:form.done")}
          onPress={() => router.back()}
        />
      }
    >
      <Whose
        value={value}
        onChange={(next) => {
          setValue(next);
          choosePlace(next);
        }}
        missing={missing}
      />
      <RefusalText message={missing ? t("books:add.choosePerson") : null} />
    </SheetContent>
  );
}

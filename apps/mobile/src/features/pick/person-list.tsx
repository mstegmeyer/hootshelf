import { findOptions, isNewName, recentPeople } from "@hootshelf/core";
import { router } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { listContacts } from "../../data/contacts.ts";
import { useLocalData } from "../../use-local-data.ts";
import { ListRow } from "../shell/list-row.tsx";
import type { PersonChoice, PickRequest } from "../shell/picker-handover.ts";
import { GroupTitle, PickFrame } from "./pick-frame.tsx";

export function PersonList({
  request,
  answer,
}: {
  request: PickRequest & { kind: "person" };
  answer: (deliver: () => void) => void;
}) {
  const { t } = useTranslation("contacts");
  const contacts = useLocalData(listContacts);
  const [search, setSearch] = useState("");
  const searching = search.trim() !== "";
  const found = searching
    ? findOptions(
        contacts.map((contact) => ({ ...contact, label: contact.name })),
        search,
      )
    : [];
  const adds = isNewName(contacts, search);
  const recent = recentPeople(contacts, request.chosenId).filter(
    (contact) => contact.lastLoanOn,
  );
  const choose = (person: PersonChoice) => {
    answer(() => request.onPick(person));
    router.back();
  };
  const add = () => choose({ name: search.trim() });
  const row = (contact: { id: string; name: string }) => (
    <ListRow
      key={contact.id}
      label={contact.name}
      selected={contact.id === request.chosenId}
      onPress={() => choose({ id: contact.id })}
    />
  );

  return (
    <PickFrame
      typing
      autoCapitalize="words"
      title={request.title}
      findLabel={t("picker.find")}
      onSearch={setSearch}
      onSubmit={() => {
        if (!searching || found.length + (adds ? 1 : 0) !== 1) return;
        if (found[0]) choose({ id: found[0].id });
        else add();
      }}
    >
      {searching ? (
        <>
          {found.map(row)}
          {adds && (
            <ListRow
              role="button"
              label={t("picker.add", { name: search.trim() })}
              onPress={add}
            />
          )}
        </>
      ) : (
        <>
          {recent.length > 0 && recent.length < contacts.length && (
            <>
              <GroupTitle>{t("picker.recent")}</GroupTitle>
              {recent.map(row)}
            </>
          )}
          {contacts.length > 0 && (
            <>
              <GroupTitle>{t("picker.everyone")}</GroupTitle>
              {contacts.map(row)}
            </>
          )}
        </>
      )}
    </PickFrame>
  );
}

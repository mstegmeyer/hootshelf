import { findOptions, isNewName, recentPeople } from "@hootshelf/core";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { PickList } from "../../components/ui/pick-list";
import { PickerPopup } from "../../components/ui/picker";
import { Pill } from "../../components/ui/pill";
import { useHeld } from "../../lib/held";
import { type Contact, type ContactChoice, contactsQuery } from "./queries";

/** Those to choose from: somebody whose deletion is held is as good as gone. */
function usePeople() {
  const { data: contacts = [] } = useQuery(contactsQuery);
  const { has } = useHeld();
  return contacts.filter(({ id }) => !has(`contact:${id}`));
}

/** The chosen person's name, or undefined while nobody is chosen. */
export function useChosenName(value: ContactChoice | null) {
  const contacts = usePeople();
  if (!value) return undefined;
  if ("name" in value) return value.name.trim() || undefined;
  return contacts.find((c) => c.id === value.id)?.name;
}

/**
 * The people of the latest loans as pills; everyone else, and a new person,
 * through a search.
 */
export function PersonPicker({
  label,
  value,
  onChange,
  autoFocus = false,
}: {
  label: string;
  value: ContactChoice | null;
  onChange: (value: ContactChoice) => void;
  /** Puts the cursor on the chosen person when the picker appears. */
  autoFocus?: boolean;
}) {
  const { t } = useTranslation("contacts");
  const contacts = usePeople();
  const [open, setOpen] = useState(false);
  const chosenId = value && "id" in value ? value.id : undefined;

  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 font-semibold text-[13px] leading-[18px]">
        {label}
      </legend>
      <div className="flex flex-wrap gap-2">
        {value && "name" in value && (
          <Pill pressed>
            <span className="truncate">{value.name}</span>
          </Pill>
        )}
        {recentPeople(contacts, chosenId).map((contact) => (
          <Pill
            key={contact.id}
            pressed={contact.id === chosenId}
            autoFocus={autoFocus && contact.id === chosenId}
            onClick={() => onChange({ id: contact.id })}
          >
            <span className="truncate">{contact.name}</span>
          </Pill>
        ))}
        <PickerPopup
          title={label}
          open={open}
          onOpenChange={setOpen}
          sheetClassName="gap-3 max-md:h-[calc(100dvh-max(48px,env(safe-area-inset-top)+16px))]"
          trigger={
            <Pill className="border-dashed pl-3">
              <Plus aria-hidden size={16} />
              {contacts.length > 0
                ? t("picker.someoneElse")
                : t("picker.newPerson")}
            </Pill>
          }
        >
          <PeopleList
            label={label}
            contacts={contacts}
            chosenId={chosenId}
            onChoose={(choice) => {
              onChange(choice);
              setOpen(false);
            }}
          />
        </PickerPopup>
      </div>
    </fieldset>
  );
}

function PeopleList({
  label,
  contacts,
  chosenId,
  onChoose,
}: {
  label: string;
  contacts: Contact[];
  chosenId: string | undefined;
  onChoose: (value: ContactChoice) => void;
}) {
  const { t } = useTranslation("contacts");
  const [search, setSearch] = useState("");
  const name = search.trim();
  const item = (contact: Contact, group = "all") => ({
    key: `${group}-${contact.id}`,
    label: contact.name,
    selected: contact.id === chosenId && group === "all",
    choose: () => onChoose({ id: contact.id }),
  });
  const recent = recentPeople(contacts, chosenId).filter((c) => c.lastLoanOn);
  const found = findOptions(
    contacts.map((contact) => ({ contact, label: contact.name })),
    search,
  );

  return (
    <PickList
      label={label}
      search={{
        label: t("picker.find"),
        value: search,
        onChange: setSearch,
        maxLength: 100,
      }}
      groups={
        name
          ? [
              {
                items: [
                  ...found.map(({ contact }) => item(contact)),
                  ...(isNewName(contacts, name)
                    ? [
                        {
                          key: "new",
                          label: t("picker.add", { name }),
                          accent: true,
                          icon: <Plus aria-hidden size={16} />,
                          choose: () => onChoose({ name }),
                        },
                      ]
                    : []),
                ],
              },
            ]
          : [
              ...(recent.length > 0 && recent.length < contacts.length
                ? [
                    {
                      heading: t("picker.recent"),
                      items: recent.map((c) => item(c, "recent")),
                    },
                  ]
                : []),
              ...(contacts.length > 0
                ? [
                    {
                      heading: t("picker.everyone"),
                      items: contacts.map((c) => item(c)),
                    },
                  ]
                : []),
            ]
      }
    />
  );
}

import {
  findOptions,
  fold,
  maxContactName,
  recentPeople,
} from "@hootshelf/core";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Field } from "../../components/ui/field";
import { Pill } from "../../components/ui/pill";
import { cn } from "../../lib/cn";
import { useHeld } from "../../lib/held";
import { coverColor } from "../books/book-cover";
import { type Contact, type ContactChoice, contactsQuery } from "./queries";

const facesShown = 7;
const suggestionsShown = 5;

/** Those to choose from: somebody whose deletion is held is as good as gone. */
function usePeople() {
  const { data: contacts = [], isSuccess } = useQuery(contactsQuery);
  const { has } = useHeld();
  return {
    contacts: contacts.filter(({ id }) => !has(`contact:${id}`)),
    isSuccess,
  };
}

/** The chosen person's name, or undefined while nobody is chosen. */
export function useChosenName(value: ContactChoice | null) {
  const { contacts } = usePeople();
  if (!value) return undefined;
  if ("name" in value) return value.name.trim() || undefined;
  return contacts.find((c) => c.id === value.id)?.name;
}

/**
 * Those with the latest loans as faces, then "Someone else", which turns into
 * a field that suggests names while one types. An empty name is nobody.
 */
export function PersonPicker({
  label,
  value,
  onChange,
  autoFocus = false,
  onSubmit,
}: {
  label: string;
  value: ContactChoice | null;
  onChange: (value: ContactChoice) => void;
  /** Puts the cursor on the chosen person when the picker appears. */
  autoFocus?: boolean;
  /** Enter on a name that nobody has yet. */
  onSubmit?: () => void;
}) {
  const { t } = useTranslation("contacts");
  const { contacts, isSuccess } = usePeople();
  const [opened, setOpened] = useState(false);
  // A new name that someone already has means that person, as on the server.
  const chosen =
    value &&
    contacts.find((contact) =>
      "id" in value
        ? contact.id === value.id
        : fold(contact.name) === fold(value.name.trim()),
    );
  const faces = recentPeople(contacts, chosen?.id, facesShown).slice(
    0,
    facesShown,
  );
  const typed = value && "name" in value ? value.name : "";
  const isTyping =
    opened ||
    (isSuccess && contacts.length === 0) ||
    (value !== null && "name" in value);
  const suggested =
    typed.trim() === ""
      ? []
      : findOptions(
          contacts.map((contact) => ({ ...contact, label: contact.name })),
          typed,
        )
          .filter(({ id }) => id !== chosen?.id)
          .slice(0, suggestionsShown);
  const choose = (id: string) => {
    setOpened(false);
    onChange({ id });
  };
  const fieldset = useRef<HTMLFieldSetElement>(null);
  // What was pressed goes with the field: the focus goes on to the face.
  const [taken, setTaken] = useState(0);
  useEffect(() => {
    if (taken === 0) return;
    fieldset.current
      ?.querySelector<HTMLElement>('[aria-pressed="true"]')
      ?.focus();
  }, [taken]);
  const take = (id: string) => {
    choose(id);
    setTaken(taken + 1);
  };

  return (
    <fieldset ref={fieldset} className="flex min-w-0 flex-col gap-3">
      <legend className="mb-2 font-semibold text-[13px] leading-[18px]">
        {label}
      </legend>
      <div className="flex flex-wrap gap-y-2">
        {faces.map((contact) => (
          <Face
            key={contact.id}
            person={contact}
            pressed={contact.id === chosen?.id}
            autoFocus={autoFocus && contact.id === chosen?.id}
            onClick={() => choose(contact.id)}
          />
        ))}
        {!isTyping && (
          <FaceButton
            name={t("picker.someoneElse")}
            onClick={() => setOpened(true)}
          >
            <span className="flex size-14 items-center justify-center rounded-full bg-chip">
              <Plus aria-hidden size={24} />
            </span>
          </FaceButton>
        )}
      </div>
      {isTyping && (
        <div className="flex flex-col gap-2">
          <Field
            label={t("picker.find")}
            value={typed}
            onChange={(event) => {
              setOpened(true);
              onChange({ name: event.target.value });
            }}
            autoFocus={opened}
            // Never the form around it: half a name would be a new person.
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.nativeEvent.isComposing) {
                return;
              }
              event.preventDefault();
              const first = chosen ?? suggested[0];
              if (first) take(first.id);
              else onSubmit?.();
            }}
            autoComplete="off"
            maxLength={maxContactName}
          />
          {suggested.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {suggested.map((contact: Contact) => (
                <Pill key={contact.id} onClick={() => take(contact.id)}>
                  <span className="truncate">{contact.name}</span>
                </Pill>
              ))}
            </div>
          )}
        </div>
      )}
    </fieldset>
  );
}

function Face({
  person,
  pressed,
  ...props
}: {
  person: { id: string; name: string };
  pressed: boolean;
  autoFocus: boolean;
  onClick: () => void;
}) {
  return (
    <FaceButton name={person.name} pressed={pressed} {...props}>
      <span
        aria-hidden
        className="flex size-14 items-center justify-center rounded-full font-semibold text-white text-xl forced-colors:border"
        style={{ background: coverColor(person.id) }}
      >
        {[...person.name][0]?.toUpperCase()}
      </span>
    </FaceButton>
  );
}

function FaceButton({
  name,
  pressed,
  children,
  ...props
}: {
  name: string;
  pressed?: boolean;
  autoFocus?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      className="group flex w-19 cursor-pointer flex-col items-center gap-1 rounded-xl py-1.5"
      {...props}
    >
      <span
        className={cn(
          "rounded-full border-3 p-0.5 transition-[scale] duration-(--d-bounce) ease-bounce",
          pressed
            ? "scale-108 border-accent forced-colors:border-[Highlight]"
            : "border-transparent",
        )}
      >
        {children}
      </span>
      <span className="wrap-anywhere line-clamp-2 text-center text-[13px] leading-[18px]">
        {name}
      </span>
    </button>
  );
}

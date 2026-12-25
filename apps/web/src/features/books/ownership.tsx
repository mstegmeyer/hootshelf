import { todayIso } from "@hootshelf/core";
import { useTranslation } from "react-i18next";
import { Field } from "../../components/ui/field";
import { Segmented } from "../../components/ui/segmented";
import { cn } from "../../lib/cn";
import { PersonPicker } from "../contacts/person-picker";
import type { ContactChoice } from "../contacts/queries";
import { LocationSelect } from "../locations/location-select";
import { NewPlaceButton } from "../locations/new-place-button";
import { copyFormat } from "./copy-dialogs";

export const ownershipKinds = ["library", "borrowed", "reading-list"] as const;
export type OwnershipKind = (typeof ownershipKinds)[number];

export type Ownership = {
  kind: OwnershipKind;
  locationId: string;
  /** The new copy's format; empty for "Not specified". */
  format: string;
  person: ContactChoice | null;
  /** The day a borrowed book goes back by; empty for none. */
  dueOn: string;
};

/** The ownership as the API takes it when adding a book. */
export function ownershipJson(ownership: Ownership) {
  if (ownership.kind === "borrowed" && ownership.person) {
    const person = ownership.person;
    return {
      borrowedFrom: "name" in person ? { name: person.name.trim() } : person,
      // The loan starts on the reader's day, not the server's.
      borrowedOn: todayIso(),
      ...(ownership.dueOn ? { borrowedDueOn: ownership.dueOn } : {}),
    };
  }
  if (ownership.kind === "reading-list") return { wantToRead: true };
  return {
    copy: {
      locationId: ownership.locationId || null,
      format: copyFormat(ownership.format),
    },
  };
}

// One set of radios: a segmented control on phones (as on the scan board),
// rows with the picker beside each choice from `sm` up (as on the add board),
// where the segments' wrapper dissolves into the rows' grid.
const segment =
  "flex items-center gap-2.5 text-sm leading-5 max-sm:h-11 max-sm:justify-center max-sm:px-1 max-sm:text-center max-sm:text-[13px] max-sm:leading-4 sm:min-h-10 sm:cursor-pointer";
const rowPlacement = {
  library: "sm:row-start-1",
  borrowed: "sm:row-start-2",
  "reading-list": "sm:col-span-2 sm:row-start-3",
};

/** "This book is": in our library, borrowed from someone, or only wanted. */
export function OwnershipFieldset({
  value,
  onChange,
  startsReading,
}: {
  value: Ownership;
  onChange: (value: Ownership) => void;
  /** The book starts as "Reading", so it is not put under "Want to read". */
  startsReading?: boolean;
}) {
  const { t } = useTranslation(["books", "loans"]);
  const choice = (kind: OwnershipKind, short: string, long: string) => ({
    value: kind,
    className: rowPlacement[kind],
    label: (
      <>
        <span className="sm:hidden">{short}</span>
        <span className="max-sm:hidden">{long}</span>
      </>
    ),
  });

  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 font-semibold text-[13px] leading-[18px]">
        {t("add.thisBookIs")}
      </legend>
      <div className="flex flex-col gap-3 sm:grid sm:grid-cols-[210px_minmax(0,1fr)] sm:items-center sm:gap-x-3 sm:gap-y-2">
        <Segmented
          kind="choice"
          name="ownership"
          className="grid grid-cols-3 max-sm:rounded-[11px] sm:contents"
          itemClassName={segment}
          selectedClassName="max-sm:bg-surface max-sm:font-semibold max-sm:text-ink"
          idleClassName="max-sm:font-medium max-sm:text-ink-nav"
          inputClassName="size-[18px] shrink-0 accent-accent max-sm:absolute max-sm:inset-0 max-sm:size-full max-sm:cursor-pointer max-sm:opacity-0"
          items={[
            choice("library", t("add.inLibrary"), t("add.inLibrary")),
            choice("borrowed", t("add.borrowedShort"), t("add.borrowedFrom")),
            choice(
              "reading-list",
              t("add.readingListShort"),
              t("add.readingList"),
            ),
          ]}
          value={value.kind}
          onChange={(kind) => onChange({ ...value, kind })}
        />
        <div
          className={cn(
            "flex min-w-0 gap-2 sm:col-start-2 sm:row-start-1",
            value.kind !== "library" && "max-sm:hidden",
          )}
        >
          <LocationSelect
            aria-label={t("add.shelf")}
            noneLabel={t("add.noLocation")}
            value={value.locationId}
            disabled={value.kind !== "library"}
            onChange={(event) =>
              onChange({ ...value, locationId: event.target.value })
            }
            className="w-full flex-1"
          />
          <NewPlaceButton
            disabled={value.kind !== "library"}
            onCreated={(locationId) => onChange({ ...value, locationId })}
          />
        </div>
        {value.kind === "borrowed" && (
          <div className="flex flex-col gap-3 sm:col-start-2 sm:row-start-2">
            <PersonPicker
              label={t("add.person")}
              value={value.person}
              onChange={(person) => onChange({ ...value, person })}
            />
            <Field
              label={t("loans:lend.dueOn")}
              type="date"
              value={value.dueOn}
              min={todayIso()}
              onChange={(event) =>
                onChange({ ...value, dueOn: event.target.value })
              }
            />
            <p className="text-ink-muted text-sm">{t("loans:borrowedNote")}</p>
          </div>
        )}
        {value.kind === "reading-list" && !startsReading && (
          <p className="flex min-h-14 items-center rounded-xl bg-sidebar px-3.5 text-ink-nav text-sm leading-5 sm:hidden">
            {t("add.readingListHint")}
          </p>
        )}
      </div>
    </fieldset>
  );
}

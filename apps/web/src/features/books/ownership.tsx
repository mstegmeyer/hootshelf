import { todayIso } from "@hootshelf/core";
import type { ContactChoice } from "../contacts/queries";
import { copyFormat } from "./copy-format";

const ownershipKinds = ["library", "borrowed", "reading-list"] as const;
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

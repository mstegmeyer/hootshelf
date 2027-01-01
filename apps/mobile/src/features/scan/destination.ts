import { formatPath, toIsoDate } from "@hootshelf/core";
import { useTranslation } from "react-i18next";
import { listContacts } from "../../data/contacts.ts";
import { listLocations } from "../../data/locations.ts";
import type { ToAddDestination } from "../../data/schema.ts";
import { useFormat } from "../../format.ts";
import { useLocalData } from "../../use-local-data.ts";
import type { Ownership } from "../books/ownership.tsx";

/** Where a book scanned offline goes; a borrowed one since the day of the scan. */
export function toDestination(ownership: Ownership): ToAddDestination {
  switch (ownership.kind) {
    case "library":
      return {
        kind: "library",
        locationId: ownership.locationId,
        format: ownership.format,
      };
    case "borrowed": {
      const person = ownership.person ?? { name: "" };
      return {
        kind: "borrowed",
        contact: "name" in person ? { name: person.name.trim() } : person,
        borrowedOn: toIsoDate(new Date()),
        dueOn: ownership.dueOn ?? null,
      };
    }
    case "reading-list":
      return { kind: "reading-list" };
  }
}

/** The stored choice, filled in when the book is confirmed. */
export function toOwnership(destination: ToAddDestination): Ownership {
  switch (destination.kind) {
    case "library":
      return {
        kind: "library",
        locationId: destination.locationId,
        format: destination.format,
        person: null,
      };
    case "borrowed":
      return {
        kind: "borrowed",
        locationId: null,
        format: null,
        person: destination.contact,
        borrowedOn: destination.borrowedOn,
        dueOn: destination.dueOn ?? null,
      };
    case "reading-list":
      return {
        kind: "reading-list",
        locationId: null,
        format: null,
        person: null,
      };
  }
}

/** "It is ours · Living room › Shelf A · Paperback" and the like. */
export function useDescribeDestination() {
  const { t } = useTranslation(["scan", "books", "add"]);
  const format = useFormat();
  const locations = useLocalData(listLocations);
  const contacts = useLocalData(listContacts);
  return (destination: ToAddDestination) => {
    switch (destination.kind) {
      case "library": {
        const place = locations.find((l) => l.id === destination.locationId);
        return [
          t("add:whose.ours", { count: 1 }),
          place ? formatPath(place.path) : t("add:whose.without"),
          destination.format && t(`books:copies.formats.${destination.format}`),
        ]
          .filter(Boolean)
          .join(" · ");
      }
      case "borrowed": {
        const { contact } = destination;
        const name =
          "name" in contact
            ? contact.name
            : contacts.find((c) => c.id === contact.id)?.name;
        const date = format.day(destination.borrowedOn);
        return name
          ? t("toAdd.borrowedFrom", { name, date })
          : t("toAdd.borrowedFromNobody", { date });
      }
      case "reading-list":
        return t("add:whose.wishlist");
    }
  };
}

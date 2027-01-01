import { useLocation } from "@tanstack/react-router";
import { LibraryBig, NotebookPen, Sun, Users } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useNeeds } from "../../features/today/use-needs";

export const navItems = [
  { key: "today", to: "/today", icon: Sun, label: "common:nav.today" },
  {
    key: "library",
    to: "/library",
    icon: LibraryBig,
    label: "common:nav.library",
  },
  {
    key: "journal",
    to: "/journal",
    icon: NotebookPen,
    label: "common:nav.journal",
  },
  { key: "people", to: "/people", icon: Users, label: "people:title" },
] as const;

export type NavKey = (typeof navItems)[number]["key"];

/**
 * The entries of the rail and the bar: which one is the current place, and the
 * number on Today of the things that need you.
 */
export function usePlaces() {
  const { t } = useTranslation(["common", "people", "today"]);
  const path = useLocation({ select: ({ pathname }) => pathname });
  const { count } = useNeeds();
  return navItems.map((item) => {
    // A book belongs to the Library.
    const isCurrent =
      path === item.to ||
      path.startsWith(`${item.to}/`) ||
      (item.key === "library" && path.startsWith("/books/"));
    const needs = item.key === "today" ? count : 0;
    return {
      ...item,
      text: t(item.label),
      isCurrent,
      needs,
      linkProps: {
        "aria-label": needs ? t("today:badge", { count: needs }) : undefined,
        ...(isCurrent && {
          "aria-current": "page" as const,
          "data-status": "active",
        }),
      },
    };
  });
}

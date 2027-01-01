import { createFileRoute } from "@tanstack/react-router";
import { JournalPage } from "../../features/journal/journal-page";
import { parseJournalSearch } from "../../features/journal/search";

export const Route = createFileRoute("/_app/journal")({
  validateSearch: parseJournalSearch,
  component: JournalPage,
});

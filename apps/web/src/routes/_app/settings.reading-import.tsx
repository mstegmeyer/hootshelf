import { createFileRoute } from "@tanstack/react-router";
import { ReadingImportPage } from "../../features/imports/reading-import-page";

export const Route = createFileRoute("/_app/settings/reading-import")({
  component: ReadingImportPage,
});

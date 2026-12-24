import { createFileRoute } from "@tanstack/react-router";
import { ImportExportPage } from "../../features/account/import-export-page";

export const Route = createFileRoute("/_app/settings/import-export")({
  component: ImportExportPage,
});

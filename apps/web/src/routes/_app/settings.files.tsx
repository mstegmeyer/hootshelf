import { createFileRoute } from "@tanstack/react-router";
import { FilesPage } from "../../features/settings/files-page";

export const Route = createFileRoute("/_app/settings/files")({
  component: FilesPage,
});

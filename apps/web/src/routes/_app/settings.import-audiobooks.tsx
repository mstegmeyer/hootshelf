import { createFileRoute, redirect } from "@tanstack/react-router";
import { AudiobookImportPage } from "../../features/imports/audiobook-import-page";

export const Route = createFileRoute("/_app/settings/import-audiobooks")({
  beforeLoad: ({ context: { user } }) => {
    if (user.role !== "admin") throw redirect({ to: "/library" });
  },
  component: AudiobookImportPage,
});

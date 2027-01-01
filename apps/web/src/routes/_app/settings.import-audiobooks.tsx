import { createFileRoute, redirect } from "@tanstack/react-router";
import { AudiobookImportPage } from "../../features/imports/audiobook-import-page";

export const Route = createFileRoute("/_app/settings/import-audiobooks")({
  beforeLoad: ({ context: { user }, location: { hash } }) => {
    if (user.role !== "admin") {
      throw redirect({ to: "/settings/you", hash, search: true });
    }
  },
  component: AudiobookImportPage,
});

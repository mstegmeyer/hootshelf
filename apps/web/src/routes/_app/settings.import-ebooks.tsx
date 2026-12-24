import { createFileRoute, redirect } from "@tanstack/react-router";
import { ImportPage } from "../../features/imports/import-page";

export const Route = createFileRoute("/_app/settings/import-ebooks")({
  beforeLoad: ({ context: { user } }) => {
    if (user.role !== "admin") throw redirect({ to: "/library" });
  },
  component: ImportPage,
});

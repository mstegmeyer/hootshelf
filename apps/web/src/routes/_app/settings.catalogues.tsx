import { createFileRoute, redirect } from "@tanstack/react-router";
import { CataloguesPage } from "../../features/catalogues/catalogues-page";

export const Route = createFileRoute("/_app/settings/catalogues")({
  beforeLoad: ({ context: { user }, location: { hash } }) => {
    if (user.role !== "admin") {
      throw redirect({ to: "/settings/you", hash, search: true });
    }
  },
  component: CataloguesPage,
});

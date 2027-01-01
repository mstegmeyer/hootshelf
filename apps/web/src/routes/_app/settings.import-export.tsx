import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/settings/import-export")({
  beforeLoad: ({ location: { hash } }) => {
    throw redirect({ to: "/settings/files", hash, search: true });
  },
});

import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/import")({
  beforeLoad: ({ location: { hash } }) => {
    throw redirect({ to: "/settings/import-ebooks", hash, search: true });
  },
});

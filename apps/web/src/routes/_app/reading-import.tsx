import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/reading-import")({
  beforeLoad: ({ location: { hash } }) => {
    throw redirect({ to: "/settings/reading-import", hash, search: true });
  },
});

import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/catalogues")({
  beforeLoad: ({ location: { hash } }) => {
    throw redirect({ to: "/settings/catalogues", hash, search: true });
  },
});

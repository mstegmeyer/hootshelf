import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/settings/")({
  beforeLoad: ({ location: { hash } }) => {
    throw redirect({ to: "/settings/you", hash, search: true });
  },
});

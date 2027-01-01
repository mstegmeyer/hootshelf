import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/users")({
  beforeLoad: ({ location: { hash } }) => {
    throw redirect({ to: "/settings/household", hash, search: true });
  },
});

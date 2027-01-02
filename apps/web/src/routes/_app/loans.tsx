import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/loans")({
  beforeLoad: ({ location: { hash } }) => {
    throw redirect({ to: "/people", hash, search: true, replace: true });
  },
});

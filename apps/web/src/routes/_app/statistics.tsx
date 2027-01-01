import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/statistics")({
  beforeLoad: ({ location: { hash } }) => {
    throw redirect({ to: "/journal", hash, search: true, replace: true });
  },
});

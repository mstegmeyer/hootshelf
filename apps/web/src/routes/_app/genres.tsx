import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/genres")({
  beforeLoad: ({ location: { hash } }) => {
    throw redirect({ to: "/settings/genres", hash, search: true });
  },
});

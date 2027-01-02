import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/reading")({
  beforeLoad: ({ location: { hash } }) => {
    throw redirect({ to: "/today", hash, search: true, replace: true });
  },
});

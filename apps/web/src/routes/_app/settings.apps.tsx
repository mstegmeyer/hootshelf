import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/settings/apps")({
  beforeLoad: ({ location: { hash } }) => {
    throw redirect({ to: "/settings/devices", hash, search: true });
  },
});

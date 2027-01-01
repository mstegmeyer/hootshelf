import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/locations")({
  beforeLoad: ({ location: { hash } }) => {
    throw redirect({
      to: "/library",
      hash,
      search: (prev) => ({ ...prev, view: "shelves" }),
      replace: true,
    });
  },
});

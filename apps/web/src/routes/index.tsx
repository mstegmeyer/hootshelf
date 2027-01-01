import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  beforeLoad: () => {
    throw redirect({
      to: "/today",
      search: true,
      hash: true,
      replace: true,
    });
  },
});

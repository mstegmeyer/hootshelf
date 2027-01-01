import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/household")({
  beforeLoad: ({ search, location: { hash } }) => {
    // The wishlists were a view of their own; now they are a part of People.
    const { view, ...rest } = search as typeof search & { view?: string };
    throw redirect({
      to: "/people",
      hash: view === "wishlists" ? "wishes" : hash,
      search: rest,
      replace: true,
    });
  },
});

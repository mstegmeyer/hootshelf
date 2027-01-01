import { createFileRoute, notFound } from "@tanstack/react-router";

/** An address that no page has, so that the menu stays around the answer. */
export const Route = createFileRoute("/_app/$")({
  loader: () => {
    throw notFound();
  },
});

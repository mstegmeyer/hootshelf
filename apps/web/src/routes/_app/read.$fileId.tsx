import { createFileRoute } from "@tanstack/react-router";
import { ReaderPage } from "../../features/reader/reader-page";

export const Route = createFileRoute("/_app/read/$fileId")({
  validateSearch: (
    search: Record<string, unknown>,
  ): { fromStart?: true; mark?: string } => ({
    ...((search.fromStart === true || search.fromStart === "true") && {
      fromStart: true,
    }),
    ...(typeof search.mark === "string" && { mark: search.mark }),
  }),
  component: ReaderPage,
});

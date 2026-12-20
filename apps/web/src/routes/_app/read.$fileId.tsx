import { createFileRoute } from "@tanstack/react-router";
import { ReaderPage } from "../../features/reader/reader-page";

export const Route = createFileRoute("/_app/read/$fileId")({
  validateSearch: (search: Record<string, unknown>): { fromStart?: true } =>
    search.fromStart === true || search.fromStart === "true"
      ? { fromStart: true }
      : {},
  component: ReaderPage,
});

import { createFileRoute } from "@tanstack/react-router";
import { ReturnedPage } from "../../features/people/returned-page";

export const Route = createFileRoute("/_app/people/returned")({
  component: ReturnedPage,
});

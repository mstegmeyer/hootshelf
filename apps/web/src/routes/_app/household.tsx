import { createFileRoute } from "@tanstack/react-router";
import { HouseholdPage } from "../../features/reading/household-page";

export const Route = createFileRoute("/_app/household")({
  component: HouseholdPage,
});

import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { HouseholdPage } from "../../features/reading/household-page";

export const Route = createFileRoute("/_app/household")({
  validateSearch: (search: Record<string, unknown>): { view?: "wishlists" } =>
    search.view === "wishlists" ? { view: "wishlists" } : {},
  component: function Household() {
    const { view = "activity" } = Route.useSearch();
    const navigate = useNavigate({ from: Route.fullPath });
    return (
      <HouseholdPage
        view={view}
        onViewChange={(next) =>
          void navigate({
            search: next === "wishlists" ? { view: next } : {},
            replace: true,
          })
        }
      />
    );
  },
});

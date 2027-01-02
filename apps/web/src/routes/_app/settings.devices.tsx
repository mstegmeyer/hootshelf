import { createFileRoute } from "@tanstack/react-router";
import { AppsPage } from "../../features/account/apps-page";

export const Route = createFileRoute("/_app/settings/devices")({
  component: AppsPage,
});

import { createFileRoute } from "@tanstack/react-router";
import { ThirdPartyPage } from "../../features/third-party/third-party-page";

export const Route = createFileRoute("/_app/settings/open-source")({
  component: ThirdPartyPage,
});

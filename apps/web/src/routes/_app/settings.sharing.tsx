import { createFileRoute, redirect } from "@tanstack/react-router";
import { SharingPage } from "../../features/settings/sharing-page";

export const Route = createFileRoute("/_app/settings/sharing")({
  beforeLoad: ({ context: { user } }) => {
    if (user.role !== "admin") throw redirect({ to: "/library" });
  },
  component: SharingPage,
});

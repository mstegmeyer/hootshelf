import { createFileRoute, redirect } from "@tanstack/react-router";
import { FilePatternsPage } from "../../features/file-patterns/file-patterns-page";

export const Route = createFileRoute("/_app/settings/files")({
  beforeLoad: ({ context: { user } }) => {
    if (user.role !== "admin") throw redirect({ to: "/library" });
  },
  component: FilePatternsPage,
});

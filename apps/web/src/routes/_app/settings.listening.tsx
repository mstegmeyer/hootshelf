import { createFileRoute } from "@tanstack/react-router";
import { ListeningPage } from "../../features/audiobooks/listening-page";

export const Route = createFileRoute("/_app/settings/listening")({
  component: ListeningPage,
});

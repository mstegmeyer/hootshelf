import { createFileRoute, redirect } from "@tanstack/react-router";
import { AppShell } from "../components/shell/app-shell";
import { parseAddBookSearch } from "../features/library/search";
import { showLanguage } from "../i18n";
import { loginRedirectSearch } from "../lib/redirect";
import { instanceQuery, sessionQuery } from "../lib/session";

/** Layout for every signed-in page. */
export const Route = createFileRoute("/_app")({
  validateSearch: parseAddBookSearch,
  beforeLoad: async ({ context: { queryClient }, location }) => {
    const instance = await queryClient.ensureQueryData(instanceQuery);
    if (instance.setupRequired) throw redirect({ to: "/setup" });
    const session = await queryClient.ensureQueryData(sessionQuery);
    if (!session) {
      throw redirect({
        to: "/login",
        search: loginRedirectSearch(location.href),
      });
    }
    await showLanguage(session.user.language);
    return { user: session.user };
  },
  component: AppShell,
});

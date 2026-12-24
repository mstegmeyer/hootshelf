import { createFileRoute, redirect } from "@tanstack/react-router";
import { LoginPage } from "../features/auth/login-page";
import { showLanguage } from "../i18n";
import { sanitizeRedirect } from "../lib/redirect";
import { instanceQuery, sessionQuery } from "../lib/session";

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => ({
    redirect: sanitizeRedirect(search.redirect),
  }),
  beforeLoad: async ({ context: { queryClient }, search }) => {
    const instance = await queryClient.ensureQueryData(instanceQuery);
    if (instance.setupRequired) throw redirect({ to: "/setup" });
    if (await queryClient.ensureQueryData(sessionQuery)) {
      throw search.redirect
        ? redirect({ href: search.redirect })
        : redirect({ to: "/library" });
    }
    await showLanguage(null);
  },
  component: LoginPage,
});

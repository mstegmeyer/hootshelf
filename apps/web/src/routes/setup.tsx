import { createFileRoute, redirect } from "@tanstack/react-router";
import { isBeginning, SetupPage } from "../features/auth/setup-page";
import { instanceQuery } from "../lib/session";

export const Route = createFileRoute("/setup")({
  beforeLoad: async ({ context: { queryClient } }) => {
    const instance = await queryClient.ensureQueryData(instanceQuery);
    // The account stands, and the page goes on to the first book.
    if (!instance.setupRequired && !isBeginning())
      throw redirect({ to: "/login" });
  },
  component: SetupPage,
});

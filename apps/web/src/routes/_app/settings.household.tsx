import { createFileRoute, redirect } from "@tanstack/react-router";
import { UsersPage } from "../../features/users/users-page";

export const Route = createFileRoute("/_app/settings/household")({
  beforeLoad: ({ context: { user }, location: { hash } }) => {
    if (user.role !== "admin") {
      throw redirect({ to: "/settings/you", hash, search: true });
    }
  },
  component: UsersPage,
});

import { createFileRoute, redirect } from "@tanstack/react-router";
import { phoneAppSectionId } from "../../features/account/phone-app";

export const Route = createFileRoute("/_app/account")({
  beforeLoad: ({ location: { hash } }) => {
    throw redirect({
      to: hash === phoneAppSectionId ? "/settings/apps" : "/settings/account",
      hash,
    });
  },
});

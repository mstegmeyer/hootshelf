import { createFileRoute, redirect } from "@tanstack/react-router";
import { phoneAppSectionId } from "../../features/account/phone-app";

export const Route = createFileRoute("/_app/settings/account")({
  beforeLoad: ({ location: { hash } }) => {
    throw redirect({
      to: hash === phoneAppSectionId ? "/settings/devices" : "/settings/you",
      hash,
      search: true,
    });
  },
});

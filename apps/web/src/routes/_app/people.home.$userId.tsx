import { createFileRoute } from "@tanstack/react-router";
import { MemberPage } from "../../features/people/member-page";

export const Route = createFileRoute("/_app/people/home/$userId")({
  component: Member,
});

function Member() {
  const { userId } = Route.useParams();
  return <MemberPage key={userId} userId={userId} />;
}

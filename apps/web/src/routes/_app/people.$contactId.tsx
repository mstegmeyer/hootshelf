import { createFileRoute } from "@tanstack/react-router";
import { PersonPage } from "../../features/people/person-page";

export const Route = createFileRoute("/_app/people/$contactId")({
  component: Person,
});

function Person() {
  const { contactId } = Route.useParams();
  return <PersonPage key={contactId} contactId={contactId} />;
}

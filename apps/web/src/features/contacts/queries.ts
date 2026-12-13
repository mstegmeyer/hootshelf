import { queryOptions } from "@tanstack/react-query";
import { api, unwrap } from "../../lib/api";
import { queryKeys } from "../../lib/query-keys";

const fetchContacts = async () => (await unwrap(api.contacts.$get())).items;

/** Everyone, by name, with their active loan counts. */
export const contactsQuery = queryOptions({
  queryKey: queryKeys.contacts.all,
  queryFn: fetchContacts,
});

export type Contact = Awaited<ReturnType<typeof fetchContacts>>[number];

/** An existing person by id, or a new person by name, as the API takes it. */
export type ContactChoice = { id: string } | { name: string };

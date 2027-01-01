import { router } from "expo-router";
import type { Candidate } from "../books/add-book-flow.ts";
import { onSessionReset } from "../session/session.ts";
import { forgetAdding } from "./adding.ts";

let handed: Candidate | undefined;
let count = 0;

// What was added names books of the copy that is about to be emptied.
onSessionReset(forgetAdding);

/** Opens the card for a book already found, without asking the server again. */
export function openAddCard({ candidate }: { candidate: Candidate }) {
  handed = candidate;
  count += 1;
  router.navigate({ pathname: "/add-book", params: { card: String(count) } });
}

export const handedCandidate = () => handed;

import { ApiError, api, unwrap } from "../../lib/api";
import type { Loan } from "./queries";
import { Overtaken } from "./return-button";

/** The book has come back since it was lent, so there is nothing to undo. */
export class CameBack extends Error {}

const asMade = (loan: Loan) =>
  JSON.stringify([loan.contact.id, loan.startedOn, loan.dueOn, loan.note]);

/**
 * Deletes a loan just made, unless somebody has changed it since. One that is
 * deleted already needs nothing.
 */
export async function undoLend(made: Loan) {
  const query = { bookId: made.book.id, limit: "100" };
  const open = await unwrap(api.loans.lent.$get({ query }));
  const now = open.items.find((loan) => loan.id === made.id);
  if (!now) {
    const returned = await unwrap(api.loans.returned.$get({ query }));
    if (returned.items.some((loan) => loan.id === made.id)) {
      throw new CameBack();
    }
    return;
  }
  if (asMade(now) !== asMade(made)) throw new Overtaken();
  try {
    await unwrap(api.loans[":id"].$delete({ param: { id: made.id } }));
  } catch (error) {
    if (!(error instanceof ApiError && error.code === "not_found")) throw error;
  }
}

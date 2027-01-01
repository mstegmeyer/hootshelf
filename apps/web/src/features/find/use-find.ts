import { createContext, useContext } from "react";

export type FindOptions = {
  text?: string;
  /** An offered book then goes on the wishlist. */
  wish?: boolean;
  /** The card of this upload. */
  upload?: string;
};

export const FindContext = createContext<{
  open: (options?: FindOptions) => void;
} | null>(null);

/** Opens the window "Find or add". */
export function useFind() {
  const find = useContext(FindContext);
  if (!find) throw new Error("useFind outside of FindProvider");
  return find;
}

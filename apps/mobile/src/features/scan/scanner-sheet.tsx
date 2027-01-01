import type { ReactNode } from "react";

/** A card's parts, for a screen to lay out. */
export type CardParts = {
  heading?: ReactNode;
  body: ReactNode;
  /** The button that takes the book, with what stands in its way. */
  submit: ReactNode;
  /** The other actions. */
  actions: ReactNode;
};

/** The parts one below the other, where the whole card scrolls. */
export const stackedCard = ({ heading, body, submit, actions }: CardParts) => (
  <>
    {heading}
    {body}
    {submit}
    {actions}
  </>
);

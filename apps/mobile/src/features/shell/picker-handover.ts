import type { TreePlace } from "@hootshelf/core";
import type { ReadingStatus } from "../../data/queue-types.ts";

/** A reading status, or what takes the current one back. */
export type StatusChoice = ReadingStatus | "notFinished" | "clear";

/** A known person, or the name of a new one, as the queue takes it. */
export type PersonChoice = { id: string } | { name: string };

/** What a picker's sheet is asked for, and where its answer goes. */
export type PickRequest = { title: string } & (
  | {
      kind: "place";
      value: string | null;
      noneLabel: string;
      /** A place that cannot be chosen, nor any inside it. */
      exclude?: string;
      allowNew: boolean;
      onPick: (id: string | null) => void;
    }
  | {
      kind: "genre";
      value: string | null;
      onPick: (id: string | null) => void;
    }
  | {
      kind: "language";
      /** A BCP 47 code, or "" for none. */
      value: string;
      /** The book's own language, listed even when it is not a common one. */
      own: string;
      onPick: (code: string) => void;
      onOther: () => void;
    }
  | {
      kind: "person";
      chosenId: string | undefined;
      onPick: (person: PersonChoice) => void;
    }
  | {
      kind: "status";
      value: ReadingStatus | undefined;
      /** The status is being cleared already. */
      clearing: boolean;
      onPick: (choice: StatusChoice) => void;
    }
  | {
      kind: "shelf";
      subtitle: string;
      places: readonly TreePlace[];
      onPick: (id: string) => void;
    }
);

// By token, since one picker can be open below another.
const open = new Map<string, PickRequest>();
let nextId = 0;

/** Returns the token to pass in the route's `request` param. */
export function startPick(request: PickRequest): string {
  nextId += 1;
  const token = String(nextId);
  open.set(token, request);
  return token;
}

export const pickRequest = (token: string) => open.get(token);

/** Consumes the request, so that it is answered at most once. */
export function takePick(token: string): PickRequest | undefined {
  const request = open.get(token);
  open.delete(token);
  return request;
}

export function cancelPick(token: string | undefined): void {
  if (token !== undefined) open.delete(token);
}

import { type InfiniteData, useQueryClient } from "@tanstack/react-query";

export type ListedUser = {
  id: string;
  name: string;
  email: string;
  role: "admin" | "member";
};

export const usersKey = ["users"];

/** A user as the Users page lists them, or undefined when it lists none. */
export const useListedUser = (id: string) =>
  useQueryClient()
    .getQueryData<InfiniteData<{ items: ListedUser[] }>>(usersKey)
    ?.pages.flatMap((page) => page.items)
    .find((user) => user.id === id);

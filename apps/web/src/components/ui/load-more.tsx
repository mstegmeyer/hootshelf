import type { ReactNode } from "react";
import { Button } from "./button";

/** The "Load more" button under a list that is read page by page. */
export function LoadMore({
  list,
  className = "self-center",
  children,
}: {
  list: {
    hasNextPage: boolean;
    isFetchingNextPage: boolean;
    fetchNextPage: () => unknown;
  };
  className?: string;
  children: ReactNode;
}) {
  if (!list.hasNextPage) return null;
  return (
    <Button
      variant="secondary"
      disabled={list.isFetchingNextPage}
      onClick={() => list.fetchNextPage()}
      className={className}
    >
      {children}
    </Button>
  );
}

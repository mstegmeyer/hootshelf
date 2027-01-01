import type { ReactNode } from "react";
import { Button } from "./button";

/** The "Load more" button under a list that is read page by page. */
export function LoadMore({
  list,
  blocked,
  className = "self-center",
  children,
}: {
  list: {
    hasNextPage: boolean;
    isFetchingNextPage: boolean;
    fetchNextPage: () => unknown;
  };
  blocked?: boolean;
  className?: string;
  children: ReactNode;
}) {
  if (!list.hasNextPage) return null;
  return (
    <Button
      variant="secondary"
      pending={list.isFetchingNextPage}
      blocked={blocked}
      onClick={() => list.fetchNextPage()}
      className={className}
    >
      {children}
    </Button>
  );
}

import type { UseQueryResult } from "@tanstack/react-query";
import { type ReactNode, type Ref, useId, useState } from "react";
import { QueryError } from "../../components/shell/error-states";

export function Section({
  ref,
  id,
  title,
  beside,
  action,
  hidden,
  children,
}: {
  ref?: Ref<HTMLElement>;
  id?: string;
  title: string;
  /** Said with the title, in its heading. */
  beside?: ReactNode;
  action?: ReactNode;
  hidden?: boolean;
  children: ReactNode;
}) {
  const headingId = useId();
  return (
    <section
      ref={ref}
      id={id}
      aria-labelledby={headingId}
      hidden={hidden}
      className="@container flex flex-col gap-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2
          id={headingId}
          className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1.5 font-serif text-section [overflow-wrap:anywhere]"
        >
          {title} {beside}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Whether the first answer is still to come. After a failure that can take long. */
export const isAwaited = (
  query: Pick<UseQueryResult<unknown>, "isLoading" | "failureCount">,
) => query.isLoading && query.failureCount === 0;

/** Whether it has been so once: what has shown must not go for a new try. */
export function useOnce(isSo: boolean) {
  const [was, setWas] = useState(isSo);
  if (isSo && !was) setWas(true);
  return isSo || was;
}

type Query = Pick<UseQueryResult<unknown>, "isLoadingError" | "error"> & {
  refetch(): Promise<unknown>;
};

/** For the first of the queries that failed. Asks all of those again. */
export function SectionError({ queries }: { queries: Query[] }) {
  const failed = queries.filter((query) => query.isLoadingError);
  const error = failed[0]?.error;
  if (!error) return null;
  return (
    <QueryError
      error={error}
      onRetry={() => {
        for (const query of failed) void query.refetch();
      }}
    />
  );
}

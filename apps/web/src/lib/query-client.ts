import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { ApiError } from "./api";

const maxRetries = 3;

/** Never retries 4xx client errors; retries transient/5xx failures up to 3 times. */
export function shouldRetryQuery(
  failureCount: number,
  error: unknown,
): boolean {
  if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
    return false;
  }
  return failureCount < maxRetries;
}

/** True when the server rejected a request because the session is missing or expired. */
export function isUnauthorizedError(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    error.status === 401 &&
    error.code === "unauthorized"
  );
}

/** True when the server does not have the thing, or not any more. */
export const isNotFoundError = (error: unknown): boolean =>
  error instanceof ApiError && error.status === 404;

/**
 * Creates the app's QueryClient with 4xx no-retry and global 401 unauthorized handling.
 */
export function createAppQueryClient(onUnauthorized: () => void): QueryClient {
  const handleError = (error: unknown) => {
    if (isUnauthorizedError(error)) onUnauthorized();
  };

  return new QueryClient({
    queryCache: new QueryCache({ onError: handleError }),
    mutationCache: new MutationCache({ onError: handleError }),
    defaultOptions: {
      queries: {
        retry: shouldRetryQuery,
      },
    },
  });
}

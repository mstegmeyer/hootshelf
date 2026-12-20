import { queryOptions } from "@tanstack/react-query";
import { api, unwrap } from "../../lib/api";
import { queryKeys } from "../../lib/query-keys";

const fetchCatalogues = () => unwrap(api.catalogues.$get());

export const cataloguesQuery = queryOptions({
  queryKey: queryKeys.catalogues.all,
  queryFn: fetchCatalogues,
});

export type CatalogueSettings = Awaited<ReturnType<typeof fetchCatalogues>>;
export type CatalogueEntry = CatalogueSettings["catalogues"][number];
export type CatalogueId = CatalogueEntry["id"];
export type TestTargetId = CatalogueId | "dnb_covers";

export const runCatalogueTest = (target?: TestTargetId) =>
  unwrap(api.catalogues.test.$post({ query: target ? { target } : {} }));

export type CatalogueTestReport = Awaited<ReturnType<typeof runCatalogueTest>>;
export type CatalogueTestResult = CatalogueTestReport["results"][number];

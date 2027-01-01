import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "../../components/ui/toast";
import { seriesQuery } from "./queries";

/** Outlives the Library: one comes back to it from the book that was last. */
const names = new Map<string, string>();

/**
 * A series goes with its last book. Says so and calls `leave` when the one
 * that is filtered by was there before and is not any more.
 */
export function useGoneSeries(id: string | undefined, leave: () => void) {
  const { t } = useTranslation("series");
  const toast = useToast();
  const { data, isFetching } = useQuery(seriesQuery);

  useEffect(() => {
    if (!data || isFetching) return;
    for (const series of data) names.set(series.id, series.name);
    const name = id ? names.get(id) : undefined;
    if (!name || data.some((series) => series.id === id)) return;
    names.delete(id as string);
    toast({ message: t("gone", { name }) });
    leave();
  }, [data, isFetching, id, leave, t, toast]);
}

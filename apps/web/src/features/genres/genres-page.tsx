import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { EmptyState } from "../../components/shell/page-header";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogTrigger,
} from "../../components/ui/dialog";
import { Field, FormError } from "../../components/ui/field";
import { HeldRow } from "../../components/ui/held-row";
import { ApiError, api, unwrap } from "../../lib/api";
import { cn } from "../../lib/cn";
import { type HeldKey, useHeld } from "../../lib/held";
import { invalidate, invalidateHeld, queryKeys } from "../../lib/query-keys";
import { useErrorMessage } from "../../lib/use-error-message";
import { useRevealPanel } from "../../lib/use-reveal-panel";
import { PartHeader } from "../settings/part-header";
import { useSettingsTitle } from "../settings/settings-title";
import { genresQuery, useSortedGenres } from "./queries";

type ListedGenre = ReturnType<typeof useSortedGenres>[number];

const heldKey = (genre: ListedGenre): HeldKey => `genre:${genre.id}`;

/** Genre changes show on books, in the Library and in the statistics. */
function useRefresh() {
  const queryClient = useQueryClient();
  return () => invalidate(queryClient, "genres");
}

function useGenreErrorMessage() {
  const { t } = useTranslation("genres");
  const errorMessage = useErrorMessage();
  return (error: Error) =>
    error instanceof ApiError && error.code === "genre_exists"
      ? t("exists")
      : errorMessage(error);
}

export function GenresPage() {
  const { t } = useTranslation(["genres", "settings"]);
  useSettingsTitle(t("settings:pages.genres.title"));
  const query = useQuery(genresQuery);
  const genres = useSortedGenres();
  const [selectedId, setSelectedId] = useState<string>();
  const selected = genres.find((genre) => genre.id === selectedId);
  const panel = useRevealPanel(selectedId);

  return (
    <>
      <PartHeader
        anchor="genres"
        title={t("title")}
        actions={<AddGenreDialog onCreated={setSelectedId} />}
      />
      {query.isError && (
        <QueryError error={query.error} onRetry={() => void query.refetch()} />
      )}
      {query.isSuccess && genres.length === 0 && (
        <EmptyState>{t("empty")}</EmptyState>
      )}
      {genres.length > 0 && (
        <div className="flex flex-wrap items-start gap-8">
          <ul
            aria-label={t("title")}
            className="min-w-0 flex-[999_1_320px] overflow-hidden rounded-xl border border-border bg-surface"
          >
            {genres.map((genre) => (
              <HeldRow
                key={genre.id}
                held={heldKey(genre)}
                label={t("deleted", { name: genre.label })}
                className="border-border border-t first:border-t-0"
                slimClassName="pr-1 pl-4"
              >
                <button
                  type="button"
                  aria-pressed={genre.id === selectedId}
                  onClick={() => setSelectedId(genre.id)}
                  className={cn(
                    "flex h-11 w-full cursor-pointer items-center gap-2 px-4 text-left text-sm",
                    genre.id === selectedId
                      ? "bg-accent-tint font-semibold"
                      : "bg-surface hover:bg-raised",
                  )}
                >
                  <span className="min-w-0 flex-1 truncate">{genre.label}</span>
                  <span className="text-[13px] text-ink-muted tabular-nums">
                    {genre.bookCount}
                  </span>
                </button>
              </HeldRow>
            ))}
          </ul>
          <section
            ref={panel}
            aria-label={selected?.label}
            className="flex min-w-0 flex-[1_1_340px] flex-col gap-4 rounded-xl border border-border bg-surface p-5"
          >
            {selected ? (
              <GenrePanel
                key={selected.id}
                genre={selected}
                onDeleted={() => setSelectedId(undefined)}
              />
            ) : (
              <p className="text-ink-muted text-sm">{t("noSelection")}</p>
            )}
          </section>
        </div>
      )}
    </>
  );
}

function AddGenreDialog({ onCreated }: { onCreated: (id: string) => void }) {
  const { t } = useTranslation(["genres", "common"]);
  const [open, setOpen] = useState(false);
  const refresh = useRefresh();
  const genreErrorMessage = useGenreErrorMessage();
  const create = useMutation({
    mutationFn: (name: string) => unwrap(api.genres.$post({ json: { name } })),
    onSuccess: async (created) => {
      await refresh();
      setOpen(false);
      onCreated(created.id);
    },
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    create.mutate(String(new FormData(event.currentTarget).get("name")));
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        create.reset();
      }}
    >
      <DialogTrigger asChild>
        <Button className="max-md:h-11 max-md:w-full">{t("add")}</Button>
      </DialogTrigger>
      <DialogContent title={t("addTitle")}>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <Field
            label={t("name")}
            name="name"
            autoComplete="off"
            maxLength={100}
            autoFocus
            required
          />
          <FormError>
            {create.error ? genreErrorMessage(create.error) : undefined}
          </FormError>
          <DialogFooter>
            <Button type="submit" pending={create.isPending}>
              {t("addSubmit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function GenrePanel({
  genre,
  onDeleted,
}: {
  genre: ListedGenre;
  onDeleted: () => void;
}) {
  const { t } = useTranslation("genres");
  const queryClient = useQueryClient();
  const refresh = useRefresh();
  const { hold } = useHeld();
  const genreErrorMessage = useGenreErrorMessage();
  const save = useMutation({
    mutationFn: (name: string) =>
      unwrap(
        api.genres[":id"].$patch({ param: { id: genre.id }, json: { name } }),
      ),
    onSuccess: refresh,
  });

  const remove = () => {
    hold({
      keys: [heldKey(genre)],
      name: genre.label,
      send: (init) =>
        unwrap(
          api.genres[":id"].$delete({ param: { id: genre.id } }, { init }),
        ),
      refresh: () =>
        invalidateHeld(queryClient, "genres", queryKeys.genres.all),
    });
    onDeleted();
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    save.mutate(String(new FormData(event.currentTarget).get("name")));
  };

  return (
    <>
      <div className="flex flex-col gap-1">
        <h2
          tabIndex={-1}
          className="break-words font-semibold font-serif text-[22px] leading-7"
        >
          {genre.label}
        </h2>
        <span className="text-[13px] text-ink-muted leading-[18px]">
          {t("books", { count: genre.bookCount })}
        </span>
      </div>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field
          label={t("name")}
          name="name"
          defaultValue={genre.label}
          autoComplete="off"
          maxLength={100}
          required
        />
        <FormError>{save.error && genreErrorMessage(save.error)}</FormError>
        <Button
          type="submit"
          pending={save.isPending}
          className="self-start max-md:h-11"
        >
          {t("save")}
        </Button>
      </form>
      <div className="border-border border-t pt-3">
        <Button variant="danger" onClick={remove} className="max-md:h-11">
          {t("delete")}
        </Button>
      </div>
    </>
  );
}

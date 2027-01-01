import {
  findOptions,
  fold,
  mostUsed,
  type Places,
  placeGenres,
} from "@hootshelf/core";
import { builtInGenreNamesOf } from "@hootshelf/locales/built-in-genres";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import { Plus, Trash2 } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { EmptyState } from "../../components/shell/page-header";
import { Button, PlainButton } from "../../components/ui/button";
import { EditInPlace } from "../../components/ui/edit-in-place";
import { Field, FormError } from "../../components/ui/field";
import { HeldRow } from "../../components/ui/held-row";
import { PickList } from "../../components/ui/pick-list";
import { useToast } from "../../components/ui/toast";
import { ApiError, api, unwrap } from "../../lib/api";
import { type HeldKey, ignoreGone, useHeld } from "../../lib/held";
import { outlivesPage } from "../../lib/page-left";
import { invalidate, invalidateHeld, queryKeys } from "../../lib/query-keys";
import { useErrorMessage } from "../../lib/use-error-message";
import { useHeldBooks } from "../books/use-held-books";
import { facetsQuery } from "../library/queries";
import { genresQuery, useSortedGenres } from "./queries";

type ListedGenre = ReturnType<typeof useSortedGenres>[number];

/**
 * All genres. To "edit" they are added, renamed and deleted where they stand;
 * to "choose" one is picked for `value`, or made by typing its name.
 */
export function GenreList({
  mode,
  value = "",
  onChoose,
}: {
  mode: "edit" | "choose";
  value?: string;
  onChoose?: (id: string | null) => void;
}) {
  return mode === "edit" ? (
    <EditList />
  ) : (
    <ChooseList value={value} onChoose={(id) => onChoose?.(id)} />
  );
}

/** Genre changes show on books, in the Library and in the statistics. */
function useCreateGenre() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => unwrap(api.genres.$post({ json: { name } })),
    onSuccess: () => invalidate(queryClient, "genres"),
  }).mutateAsync;
}

function useGenreErrorMessage() {
  const { t } = useTranslation("genres");
  const errorMessage = useErrorMessage();
  return (error: unknown) =>
    error instanceof ApiError && error.code === "genre_exists"
      ? t("exists")
      : errorMessage(error as Error);
}

function ChooseList({
  value,
  onChoose,
}: {
  value: string;
  onChoose: (genreId: string | null) => void;
}) {
  const { t } = useTranslation(["genres", "common"]);
  const genres = useSortedGenres();
  const create = useCreateGenre();
  const toast = useToast();
  const errorMessage = useGenreErrorMessage();
  const [search, setSearch] = useState("");
  /** The names being made, by how they are compared. */
  const [making, setMaking] = useState<ReadonlySet<string>>(new Set());
  const requests = useRef(new Map<string, ReturnType<typeof create>>());
  /**
   * What is being made belongs to this list: a later choice or the list being
   * closed drops it.
   */
  const wanted = useRef<symbol>(undefined);
  useEffect(
    () => () => {
      wanted.current = undefined;
    },
    [],
  );

  const choose = (id: string) => {
    wanted.current = undefined;
    onChoose(id || null);
  };
  const request = (name: string) => {
    const key = fold(name);
    const already = requests.current.get(key);
    if (already) return already;
    const made = create(name);
    requests.current.set(key, made);
    setMaking(new Set(requests.current.keys()));
    made
      .catch((error: unknown) =>
        toast({
          message: t("notAdded", { name, reason: errorMessage(error) }),
          tone: "error",
        }),
      )
      .finally(() => {
        requests.current.delete(key);
        setMaking(new Set(requests.current.keys()));
      });
    return made;
  };
  const add = async (name: string) => {
    const mine = Symbol();
    wanted.current = mine;
    const made = await request(name).catch(() => undefined);
    if (made && wanted.current === mine) choose(made.id);
  };

  const typed = search.trim();
  const searching = typed !== "";
  const item = (id: string, label: string, group = "all") => ({
    key: `${group}-${id}`,
    label,
    selected: id === value && group === "all",
    choose: () => choose(id),
  });
  const used = mostUsed(
    genres.map((genre) => ({ ...genre, count: genre.bookCount })),
  );
  // The server refuses a built-in genre's name in any language.
  const holder = genres.find((genre) =>
    (genre.name === null
      ? [genre.label, ...builtInGenreNamesOf(genre.key ?? "")]
      : [genre.label]
    ).some((name) => fold(name) === fold(typed)),
  );
  const hits = findOptions(genres, search);
  const found = holder && !hits.includes(holder) ? [holder, ...hits] : hits;
  const addItem = {
    key: "add",
    label: t("addNamed", { name: typed }),
    accent: true,
    busy: making.has(fold(typed)),
    icon: <Plus aria-hidden size={16} />,
    choose: () => void add(typed),
  };

  return (
    <PickList
      label={t("genre")}
      search={{
        label: t("find"),
        value: search,
        onChange: setSearch,
        maxLength: 100,
      }}
      groups={
        searching
          ? [
              {
                items: [
                  ...found.map((g) => item(g.id, g.label)),
                  ...(holder ? [] : [addItem]),
                ],
              },
            ]
          : [
              ...(used.length > 0
                ? [
                    {
                      heading: t("common:mostUsed"),
                      items: used.map((g) => item(g.id, g.label, "used")),
                    },
                  ]
                : []),
              {
                heading: t("all"),
                items: [
                  item("", t("none")),
                  ...genres.map((g) => item(g.id, g.label)),
                ],
              },
            ]
      }
    />
  );
}

function EditList() {
  const { t, i18n } = useTranslation("genres");
  const query = useQuery(genresQuery);
  const genres = useSortedGenres();
  const { data: facets } = useQuery(facetsQuery({}, useHeldBooks()));
  const without =
    facets?.genre.options.find((option) => option.value === "none")?.count ?? 0;
  const [shown, setShown] = useState<Places | null>(null);
  const places = query.data
    ? placeGenres(
        shown,
        genres,
        new Intl.Collator(i18n.resolvedLanguage).compare,
        () => document.activeElement instanceof HTMLInputElement,
      )
    : null;
  // What was kept from an earlier visit may be old: nothing stays by it.
  if (
    places &&
    query.isFetchedAfterMount &&
    JSON.stringify(places) !== JSON.stringify(shown)
  ) {
    setShown(places);
  }
  const byId = new Map(genres.map((genre) => [genre.id, genre]));
  const inPlace = (ids: string[] = []) =>
    ids.flatMap((id) => byId.get(id) ?? []);
  const used = inPlace(places?.used);
  const unused = inPlace(places?.unused);

  const rows = (listed: ListedGenre[]) => (
    <ul className="gap-x-14 lg:columns-2">
      {listed.map((genre) => (
        <GenreRow key={genre.id} genre={genre} />
      ))}
    </ul>
  );

  return (
    <div className="flex flex-col gap-4">
      <NewGenre />
      {without > 0 && (
        <p className="flex flex-wrap items-center gap-x-3 text-ink-muted text-sm">
          {t("withoutGenre", { count: without })}
          <Link
            to="/library"
            search={{ genre: "none" }}
            className="flex min-h-11 items-center font-medium"
          >
            {t("showThem")}
          </Link>
        </p>
      )}
      {query.isError && (
        <QueryError error={query.error} onRetry={() => void query.refetch()} />
      )}
      {query.isSuccess && genres.length === 0 && (
        <EmptyState>{t("empty")}</EmptyState>
      )}
      {genres.length > 0 && (
        // biome-ignore lint/a11y/useSemanticElements: not the fields of a form
        <div role="group" aria-label={t("title")}>
          {used.length > 0 && rows(used)}
          {unused.length > 0 && (
            <>
              <h3 className="mt-6 mb-1 font-semibold text-ink-muted text-sm">
                {t("unused")}
              </h3>
              {rows(unused)}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function NewGenre() {
  const { t } = useTranslation("genres");
  const create = useCreateGenre();
  const toast = useToast();
  const reason = useGenreErrorMessage();
  const field = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [waiting, setWaiting] = useState(0);
  const [added, setAdded] = useState("");
  const [refused, setRefused] = useState<{ name: string; error: unknown }[]>(
    [],
  );
  /** Names are sent one after the other, so that they arrive as typed. */
  const queue = useRef(Promise.resolve());
  const isOpen = useRef(true);
  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    field.current?.focus();
    const typed = name.trim();
    if (!typed) return;
    setName("");
    setRefused([]);
    setWaiting((count) => count + 1);
    queue.current = queue.current.then(async () => {
      try {
        await create(typed);
        setAdded(t("added", { name: typed }));
      } catch (error) {
        if (isOpen.current) {
          setRefused((before) => [...before, { name: typed, error }]);
          setName((now) => now || typed);
        } else {
          toast({
            message: t("notAdded", { name: typed, reason: reason(error) }),
            tone: "error",
          });
        }
      }
      setWaiting((count) => count - 1);
    });
  };

  return (
    <form onSubmit={submit} autoComplete="off" className="flex flex-col gap-2">
      <div className="flex max-w-md flex-wrap items-end gap-2">
        <div className="min-w-0 flex-[1_1_12rem]">
          <Field
            ref={field}
            label={t("newName")}
            placeholder={t("newPlaceholder")}
            maxLength={100}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
        {/* A typed name may follow while one is sent. */}
        <Button type="submit" pending={waiting > 0 && !name.trim()}>
          {t("addSubmit")}
        </Button>
      </div>
      <p aria-live="polite" className="sr-only">
        {added}
      </p>
      {refused.map((entry) => (
        <FormError key={entry.name}>
          {entry.name === name.trim()
            ? reason(entry.error)
            : t("notAdded", { name: entry.name, reason: reason(entry.error) })}
        </FormError>
      ))}
    </form>
  );
}

/** A filter of the Library by a genre goes with it. */
function useForgetGenre() {
  const router = useRouter();
  const navigate = useNavigate({ from: "/library" });
  return (id: string) => {
    const { pathname, search } = router.state.location;
    if (
      pathname !== "/library" ||
      (search as { genre?: string }).genre !== id
    ) {
      return;
    }
    void navigate({
      search: (before) => ({ ...before, genre: undefined }),
      replace: true,
    });
  };
}

function GenreRow({ genre }: { genre: ListedGenre }) {
  const { t } = useTranslation(["genres", "common"]);
  const queryClient = useQueryClient();
  const { hold } = useHeld();
  const forget = useForgetGenre();
  const errorMessage = useGenreErrorMessage();
  const held: HeldKey = `genre:${genre.id}`;
  const about = (word: string) =>
    t("common:action.about", { word, about: genre.label });
  const books = t("books", { count: genre.bookCount });

  const rename = useMutation({
    mutationFn: (name: string) =>
      unwrap(
        api.genres[":id"].$patch(
          { param: { id: genre.id }, json: { name } },
          outlivesPage,
        ),
      ),
    onSuccess: () => invalidate(queryClient, "genres"),
  });

  const remove = () => {
    hold({
      keys: [held],
      name: genre.label,
      send: async (init) => {
        await unwrap(
          api.genres[":id"].$delete({ param: { id: genre.id } }, { init }),
        ).catch(ignoreGone);
        forget(genre.id);
      },
      refresh: () =>
        invalidateHeld(queryClient, "genres", queryKeys.genres.all),
    });
  };

  return (
    <HeldRow
      held={held}
      label={t("deleted", { name: genre.label })}
      className="flex min-h-[52px] break-inside-avoid items-center border-border border-b py-0.5"
    >
      <div className="flex w-full min-w-0 items-center gap-2">
        <div className="min-w-0 flex-1">
          <EditInPlace
            value={genre.label}
            label={t("renameTitle", { name: genre.label })}
            pressLabel={t("renamePress", { name: genre.label })}
            maxLength={100}
            emptyMessage={t("nameEmpty")}
            save={rename.mutateAsync}
            reason={errorMessage}
            className="min-h-11 w-full px-1 font-semibold"
          />
        </div>
        {genre.bookCount > 0 ? (
          <Link
            to="/library"
            search={{ genre: genre.id }}
            aria-label={about(books)}
            className="flex min-h-11 shrink-0 items-center text-sm tabular-nums"
          >
            {books}
          </Link>
        ) : (
          <span className="shrink-0 text-ink-muted text-sm">
            {t("noBooks")}
          </span>
        )}
        <PlainButton
          aria-label={about(t("delete"))}
          onClick={remove}
          className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-round text-ink-muted hover:bg-chip hover:text-ink"
        >
          <Trash2 aria-hidden size={18} />
        </PlainButton>
      </div>
    </HeldRow>
  );
}

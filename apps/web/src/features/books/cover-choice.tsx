import {
  type CoverOption,
  coverOptions,
  createCoverTrial,
} from "@hootshelf/core";
import {
  onlineManager,
  type QueryClient,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { ImageOff, X } from "lucide-react";
import { Popover } from "radix-ui";
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { Dialog, DialogContent } from "../../components/ui/dialog";
import { FormError } from "../../components/ui/field";
import { leaves } from "../../components/ui/leaves";
import { useToast } from "../../components/ui/toast";
import { ApiError } from "../../lib/api";
import { cn } from "../../lib/cn";
import { useDesktop } from "../../lib/use-desktop";
import { useErrorMessage } from "../../lib/use-error-message";
import { BookCover } from "./book-cover";
import { useBookErrorMessage } from "./book-form";
import { coverPreview, coverTypes, isImageFile } from "./cover-file";
import {
  type BookDetail,
  chooseCover,
  coversQuery,
  deleteCover,
  refreshCatalogue,
  uploadCover,
} from "./queries";

/** A cover to put on the book; the `key` of a found one is its address. */
type Tried = { key: string; kind: "current" | "own" | "found"; file?: File };

type Watcher = {
  onChange: () => void;
  onTaken: () => void;
  onError: (error: Error, option: Tried) => void;
};

function makeTrial(book: BookDetail, queryClient: QueryClient) {
  const { id, coverUrl, thumbnailUrl } = book;
  let kept: Promise<Blob | null> | undefined;
  const load = async () => {
    if (!coverUrl) return null;
    const response = await fetch(coverUrl);
    // A cover whose file the server lost: the book can still get a new one.
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Cover answered ${response.status}`);
    return response.blob();
  };
  /** The old cover's bytes, from which it can be put back. */
  const keep = () => {
    kept ??= load().catch((error: unknown) => {
      kept = undefined;
      throw error;
    });
    return kept;
  };
  let watcher: Watcher | undefined;
  const send = async (request: Promise<unknown>) => {
    try {
      await request;
      watcher?.onTaken();
    } finally {
      // Also after a failure: a lost answer may hide a change on the server.
      void refreshCatalogue(queryClient);
    }
  };
  const cover = createCoverTrial<Tried>({
    // Nothing is tried before the old cover is safe.
    put: async (option) => {
      await keep();
      await send(
        option.file
          ? uploadCover(id, option.file)
          : chooseCover(id, option.key),
      );
    },
    restore: async () => {
      const old = await keep();
      await send(
        old
          ? uploadCover(id, new File([old], "cover", { type: old.type }))
          : deleteCover(id),
      );
    },
    isUnanswered: (error) => !(error instanceof ApiError),
    onChange: () => watcher?.onChange(),
    onError: (error, option) => watcher?.onError(error, option),
    onIdle: () => {
      if (sending.get(id) === trial) sending.delete(id);
    },
  });
  const trial = {
    id,
    thumbnailUrl,
    keep,
    cover,
    watch(next: Watcher) {
      watcher = next;
    },
  };
  return trial;
}

/**
 * Trials that were still sending when their choice closed: one opened again
 * keeps the presses in order, and its first cover stays the first.
 */
const sending = new Map<string, ReturnType<typeof makeTrial>>();

const useOnline = () =>
  useSyncExternalStore(
    (onChange) => onlineManager.subscribe(onChange),
    () => onlineManager.isOnline(),
  );

type ChoiceProps = {
  book: BookDetail;
  /** What holds the cover's button, beside which the choice opens. */
  anchor: RefObject<HTMLElement | null>;
  onClose: () => void;
};

/**
 * "Choose cover": every press puts that cover on the book at once. Beside the
 * cover on a wide page, a sheet with the cover on top on a phone.
 */
export function CoverChoice({ book, anchor, onClose }: ChoiceProps) {
  const { t } = useTranslation(["books", "common"]);
  const queryClient = useQueryClient();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const saveErrorMessage = useBookErrorMessage();
  const isWide = useDesktop();
  const titleId = useId();
  const [trial] = useState(
    () => sending.get(book.id) ?? makeTrial(book, queryClient),
  );
  const [, setChanges] = useState(0);
  const [failure, setFailure] = useState<Error | null>(null);
  const [refusedKeys, setRefusedKeys] = useState<string[]>([]);

  const reason = (error: Error) =>
    error instanceof ApiError && error.code === "metadata_unavailable"
      ? t("covers.failed")
      : saveErrorMessage(error);
  useEffect(() => {
    trial.watch({
      onChange: () => setChanges((changes) => changes + 1),
      onTaken: () => setFailure(null),
      onError: (error, option) => {
        setFailure(error);
        if (error instanceof ApiError) {
          setRefusedKeys((keys) => [...keys, option.key]);
        }
      },
    });
    return () =>
      trial.watch({
        onChange: () => {},
        onTaken: () => {},
        onError: (error) => {
          // The book has gone since: there is nothing left to say about it.
          if (error instanceof ApiError && error.status === 404) return;
          toast({
            message: t("covers.notSaved", {
              title: book.title,
              reason: reason(error),
            }),
            tone: "error",
          });
        },
      });
  });

  const press = (option: Tried) => {
    setFailure(null);
    if (trial.cover.isSending || option.key !== trial.cover.current) {
      sending.set(trial.id, trial);
    }
    trial.cover.press(option);
  };
  const focusCover = () => anchor.current?.querySelector("button");

  const content = (
    <Choices
      book={book}
      cover={
        !isWide && (
          <BookCover
            id={book.id}
            title={book.title}
            authors={book.authors}
            imageUrl={book.coverUrl}
            smallUrl={book.thumbnailUrl}
            size="page"
            className="self-center"
          />
        )
      }
      refusedKeys={refusedKeys}
      trial={trial}
      onPress={press}
      failure={failure && reason(failure)}
      loadError={errorMessage}
    />
  );

  if (!isWide) {
    return (
      <Dialog open onOpenChange={onClose}>
        <DialogContent
          title={t("covers.title")}
          layout="sheet"
          closeFocus={focusCover}
          className="overflow-hidden"
        >
          {content}
        </DialogContent>
      </Dialog>
    );
  }
  return (
    <Popover.Root open modal onOpenChange={onClose}>
      <Popover.Anchor virtualRef={anchor as RefObject<HTMLElement>} />
      <Popover.Portal>
        <Popover.Content
          ref={leaves}
          side="right"
          align="start"
          sideOffset={16}
          collisionPadding={16}
          aria-labelledby={titleId}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            focusCover()?.focus();
          }}
          className="z-50 flex max-h-(--radix-popover-content-available-height) w-[440px] max-w-(--radix-popover-content-available-width) origin-(--radix-popover-content-transform-origin) animate-menu-in flex-col gap-4 rounded-panel bg-surface p-5 shadow-float data-leaving:animate-window-out forced-colors:border"
        >
          <div className="flex items-center justify-between gap-3">
            <h2
              id={titleId}
              className="min-w-0 break-words font-[560] font-serif text-[1.4375rem] leading-[1.2]"
            >
              {t("covers.title")}
            </h2>
            <Popover.Close
              aria-label={t("common:form.close")}
              className="-my-1 -mr-2 flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-ink hover:bg-raised"
            >
              <X aria-hidden size={20} />
            </Popover.Close>
          </div>
          {content}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** The places to press, and the way to an own picture. */
function Choices({
  book,
  cover,
  refusedKeys,
  trial,
  onPress,
  failure,
  loadError,
}: {
  book: BookDetail;
  /** The book's cover, where the choice does not open beside it. */
  cover: ReactNode;
  /** Own pictures among these were refused by the server. */
  refusedKeys: string[];
  trial: ReturnType<typeof makeTrial>;
  onPress: (option: Tried) => void;
  failure: string | null;
  loadError: (error: Error) => string;
}) {
  const { t } = useTranslation(["books", "common"]);
  const isOnline = useOnline();
  const covers = useQuery(
    coversQuery(book.isbns, book.language, book.title, book.authors[0]),
  );
  const [owns, setOwns] = useState<{ file: File; previewUrl: string }[]>([]);
  // The one before comes back when the server refuses the last.
  const own = owns.findLast((each) => !refusedKeys.includes(each.previewUrl));
  const [refused, setRefused] = useState(false);
  const [broken, setBroken] = useState<string[]>([]);
  const [oldUrl, setOldUrl] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  // What is said may lie out of sight, or be moved there by covers that
  // arrive later.
  const said = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the covers move it
  useEffect(() => {
    said.current?.scrollIntoView({ block: "nearest" });
  }, [failure, refused, covers.data]);
  const yoursId = useId();
  const othersId = useId();
  const ownId = useId();

  // The first place shows the kept bytes: the book's old address answers with
  // whatever cover it has now.
  useEffect(() => {
    let url: string | null = null;
    let gone = false;
    trial
      .keep()
      .then((blob) => blob && coverPreview(blob))
      .then((preview) => {
        url = preview;
        if (gone && url) URL.revokeObjectURL(url);
        else setOldUrl(url);
      })
      // Said by the first press, which loads it again.
      .catch(() => {});
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [trial]);
  const previews = useRef<string[]>([]);
  useEffect(
    () => () => {
      for (const url of previews.current) URL.revokeObjectURL(url);
    },
    [],
  );

  const press = (option: Tried) => {
    if (!isOnline) return;
    setRefused(false);
    onPress(option);
  };
  const take = async (file: File) => {
    if (!isOnline) return;
    setRefused(false);
    const previewUrl = await coverPreview(file);
    setRefused(!previewUrl);
    if (!previewUrl) return;
    previews.current.push(previewUrl);
    setOwns((before) => [...before, { file, previewUrl }]);
    press({ key: previewUrl, kind: "own", file });
  };
  const taken = useRef(take);
  taken.current = take;
  useEffect(() => {
    const paste = (event: ClipboardEvent) => {
      const file = event.clipboardData?.files[0];
      if (!file || !isImageFile(file)) return;
      event.preventDefault();
      void taken.current(file);
    };
    // On the window: a picture that misses the choice would leave the app.
    const dragOver = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
    };
    const drop = (event: DragEvent) => {
      const file = event.dataTransfer?.files[0];
      if (!file) return;
      event.preventDefault();
      void taken.current(file);
    };
    window.addEventListener("paste", paste);
    window.addEventListener("dragover", dragOver);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("paste", paste);
      window.removeEventListener("dragover", dragOver);
      window.removeEventListener("drop", drop);
    };
  }, []);

  const options = coverOptions({
    items: covers.data?.items ?? [],
    currentUrl: null,
    own: own?.previewUrl ?? null,
    failed: broken,
  });
  const ownOption = options.own;
  const count =
    options.yours.length + options.others.length + (ownOption ? 1 : 0);

  const place = (
    option: CoverOption<NonNullable<typeof covers.data>["items"][number]>,
    position: number,
  ) => {
    let previewUrl: string | null;
    let lines: (string | number)[];
    let label: string | undefined;
    if (option.kind === "current") {
      previewUrl = oldUrl ?? trial.thumbnailUrl;
      lines = [t("covers.current"), t("covers.inLibrary")];
    } else if (option.kind === "own") {
      previewUrl = option.key;
      lines = [t("covers.ownImage")];
    } else {
      const { item } = option;
      previewUrl = item.previewUrl;
      const source = t(`sources.${item.source}`);
      const year = item.publishedYear;
      lines = item.sameEdition
        ? [source, t("covers.yourIsbn")]
        : year
          ? [year, source]
          : [source];
      label = year
        ? t("covers.optionYear", { source, year })
        : t("covers.option", { source });
    }
    const isPressed = trial.cover.pressed === option.key;
    return (
      <li key={option.key}>
        <button
          type="button"
          aria-pressed={isPressed}
          aria-busy={isPressed && trial.cover.current !== option.key}
          aria-disabled={!isOnline}
          aria-label={t("covers.optionAt", {
            name: label ?? lines.join(", "),
            position,
            count,
          })}
          onClick={() =>
            press({
              key: option.key,
              kind: option.kind,
              file: option.kind === "own" ? own?.file : undefined,
            })
          }
          className="flex w-full cursor-pointer flex-col gap-1.5 break-words text-left aria-disabled:cursor-default aria-disabled:opacity-50"
        >
          {previewUrl ? (
            <img
              src={previewUrl}
              alt=""
              onError={() => setBroken((urls) => [...urls, option.key])}
              className={cn(
                "aspect-[2/3] w-full rounded bg-chip object-contain",
                isPressed &&
                  "ring-[3px] ring-accent ring-offset-2 ring-offset-surface",
              )}
            />
          ) : (
            <span
              className={cn(
                "flex aspect-[2/3] w-full items-center justify-center rounded bg-chip text-ink-muted",
                isPressed &&
                  "ring-[3px] ring-accent ring-offset-2 ring-offset-surface",
              )}
            >
              <ImageOff aria-hidden size={24} />
            </span>
          )}
          <span className="flex flex-col text-[13px] leading-[18px]">
            <span className="font-semibold">{lines[0]}</span>
            <span className="text-ink-muted">{lines[1]}</span>
          </span>
        </button>
      </li>
    );
  };
  const grid =
    "grid grid-cols-[repeat(auto-fill,minmax(min(5.5rem,25%),1fr))] gap-x-4 gap-y-3";
  const heading = "mb-2 font-semibold text-sm";

  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset does not scroll as a flex box in every browser
    <div
      role="group"
      aria-label={t("covers.title")}
      className="-m-1.5 flex min-h-0 flex-col gap-4 overflow-y-auto p-1.5"
    >
      {cover}
      {!isOnline && (
        <p role="status" className="text-ink-muted text-sm">
          {t("covers.offline")}
        </p>
      )}
      {failure && (
        <div ref={said}>
          <FormError>{failure}</FormError>
        </div>
      )}
      <section aria-labelledby={yoursId}>
        <h3 id={yoursId} className={heading}>
          {t("covers.yourEdition")}
        </h3>
        <ul className={grid}>
          {options.yours.map((option, index) => place(option, index + 1))}
          {covers.isLoading && (
            <li>
              <span role="status" className="sr-only">
                {t("covers.searching")}
              </span>
              <div
                aria-hidden
                className="aspect-[2/3] w-full animate-pulse rounded bg-chip"
              />
            </li>
          )}
        </ul>
      </section>
      {options.others.length > 0 && (
        <section aria-labelledby={othersId}>
          <h3 id={othersId} className={heading}>
            {covers.data?.byTitle
              ? t("covers.possiblyOtherEdition")
              : t("covers.otherEditions")}
          </h3>
          <ul className={grid}>
            {options.others.map((option, index) =>
              place(option, options.yours.length + index + 1),
            )}
          </ul>
        </section>
      )}
      {covers.data && options.yours.length + options.others.length === 1 && (
        <p role="status" className="text-ink-muted text-sm">
          {covers.data.incomplete
            ? t("lookup.unavailable")
            : t("covers.noneFound")}
        </p>
      )}
      {covers.error && <FormError>{loadError(covers.error)}</FormError>}
      <section aria-labelledby={ownId} className="flex flex-col items-start">
        <h3 id={ownId} className={heading}>
          {t("covers.ownImage")}
        </h3>
        {ownOption && (
          <ul className={cn(grid, "mb-3 w-full")}>{place(ownOption, count)}</ul>
        )}
        <input
          ref={input}
          type="file"
          accept={coverTypes}
          hidden
          aria-label={t("covers.upload")}
          onChange={(event) => {
            const file = event.target.files?.[0];
            // Picking the same file again must count as a change.
            event.target.value = "";
            if (file) void take(file);
          }}
        />
        <Button
          variant="secondary"
          className="min-h-11"
          aria-disabled={!isOnline}
          onClick={() => isOnline && input.current?.click()}
        >
          {t("covers.upload")}
        </Button>
        {refused && (
          <div ref={said}>
            <FormError>{t("form.imageInvalid")}</FormError>
          </div>
        )}
      </section>
    </div>
  );
}

import { normalizeIsbn, parseBookQuery, type Standing } from "@hootshelf/core";
import { useQuery } from "@tanstack/react-query";
import {
  type NavigateOptions,
  useBlocker,
  useNavigate,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import {
  FolderUp,
  HandHelping,
  type LucideIcon,
  Pencil,
  RotateCw,
  Tag,
  Target,
  Upload,
} from "lucide-react";
import {
  type ComponentProps,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import {
  Dialog,
  DialogContent,
  DiscardQuestion,
} from "../../components/ui/dialog";
import {
  type PickGroup,
  type PickItem,
  PickList,
} from "../../components/ui/pick-list";
import { Ring } from "../../components/ui/ring";
import { useToast } from "../../components/ui/toast";
import { sessionQuery } from "../../lib/session";
import { AddCard, type CardStart } from "../add/add-card";
import { AddedTray } from "../add/added-tray";
import { droppedFiles, sortDropped } from "../add/dropped-files";
import { FileCard } from "../add/file-card";
import { type KeepAdding, useKeepAdding } from "../add/use-keep-adding";
import { ebookTypes } from "../books/add-book-upload";
import { BookCover } from "../books/book-cover";
import type { LibraryItem } from "../library/queries";
import { LendDialog } from "../loans/lend-panel";
import { Avatar } from "../people/avatar";
import { memberPage, personPage } from "../people/links";
import { placeTranslate } from "../reading/book-reading";
import { reachedText } from "../reading/reached-text";
import { audioTypes } from "../uploads/upload";
import {
  getUploadRuns,
  giveUploadTo,
  startUpload,
  useUploadRuns,
} from "../uploads/upload-runs";
import { findGroups, type Group, type Hit } from "./find-groups";
import { FindContext, type FindOptions } from "./use-find";
import { useCommands, useResults } from "./use-results";

const commandIcons: Record<string, LucideIcon> = {
  upload: Upload,
  folder: FolderUp,
  hand: Pencil,
  lend: HandHelping,
  goal: Target,
  genres: Tag,
  retry: RotateCw,
};

declare module "@tanstack/react-router" {
  interface HistoryState {
    /** The window "Find or add" is open over the page. */
    find?: boolean;
    /** In it, the card of a found book stands in place of the results. */
    findCard?: boolean;
  }
}

const findButton = () =>
  [...document.querySelectorAll<HTMLElement>("[data-find]")].find((element) =>
    element.checkVisibility(),
  );

/** The window "Find or add", above the pages. */
export function FindProvider({ children }: { children: ReactNode }) {
  const { isOpen, show, close } = useFindEntry();
  const keep = useKeepAdding(isOpen);
  const emptyTray = keep.reset;
  const [text, setText] = useState("");
  const [wish, setWish] = useState(false);
  const [preset, setPreset] = useState<FindOptions>({});
  const [lending, setLending] = useState(false);
  const [card, setCard] = useState<FindCard>();
  /** The upload whose book is being chosen in the field. */
  const [choosing, setChoosing] = useState<string>();
  const [typed, setTyped] = useState(false);
  const router = useRouter();
  const hasCard = useRouterState({
    select: (state) => state.location.state.findCard === true,
  });
  const opener = useRef<Element>(null);
  /** The window that takes the focus after this one is elsewhere. */
  const went = useRef(false);
  const openedOn = useRef("");
  const showCard = useCallback(
    (next: FindCard) => {
      setCard(next);
      setTyped(false);
      setChoosing(undefined);
      void router.navigate({
        to: ".",
        search: true,
        hash: true,
        state: (previous) => ({ ...previous, findCard: true }),
        replace: router.history.location.state.findCard === true,
        resetScroll: false,
      });
    },
    [router],
  );
  const find = useMemo(
    () => ({
      open: async (options: FindOptions = {}) => {
        opener.current = document.activeElement;
        went.current = false;
        setCard(undefined);
        setTyped(false);
        emptyTray();
        setText(options.text ?? "");
        setWish(options.wish ?? false);
        setPreset(options);
        setChoosing(undefined);
        openedOn.current = window.location.pathname;
        await show();
        const { upload, byHand } = options;
        if (upload) showCard({ upload, wish: false });
        else if (byHand) {
          showCard({ start: { byHand }, wish: options.wish ?? false });
        }
      },
    }),
    [show, showCard, emptyTray],
  );
  const shownCard = hasCard ? card : undefined;

  const take = useTakeFiles((first) => {
    const isBusy =
      shownCard &&
      (typed ||
        ("upload" in shownCard &&
          getUploadRuns().some(
            (run) => run.id === shownCard.upload && run.state !== "done",
          )));
    // What is being done is not thrown away: the file waits in the pill.
    if (isBusy) return;
    if (isOpen) showCard({ upload: first, wish: false });
    else void find.open({ upload: first });
  });
  useFileDrop(take, isOpen);

  const back = () => {
    const before = opener.current;
    return before instanceof HTMLElement &&
      before !== document.body &&
      before.isConnected &&
      before.checkVisibility()
      ? before
      : findButton();
  };
  const closeFocus = () => {
    const now = document.activeElement;
    if (now?.closest('[role="dialog"]:not([data-leaving])')) {
      return now as HTMLElement;
    }
    const isElsewhere =
      went.current || window.location.pathname !== openedOn.current;
    return isElsewhere ? document.getElementById("main") : back();
  };

  return (
    <FindContext value={find}>
      {children}
      <Dialog open={isOpen} onOpenChange={(next) => !next && close()}>
        <FindWindow
          keep={keep}
          dirty={shownCard !== undefined && typed}
          card={shownCard}
          onCard={showCard}
          onCardBack={() => router.history.back()}
          onFiles={take}
          choosing={choosing}
          onChoosing={setChoosing}
          onTyped={setTyped}
          text={text}
          onText={setText}
          wish={wish}
          preset={preset}
          closeFocus={closeFocus}
          onLeave={(to) => {
            went.current = to === "page";
            // Going on to a page replaces the entry.
            if (to === "page") return;
            if (to === "lend") setLending(true);
            close();
          }}
        />
      </Dialog>
      <LendDialog open={lending} onOpenChange={setLending} returnFocus={back} />
    </FindContext>
  );
}

/**
 * The window is an entry of its own in the history: Back closes it, and closing
 * it in any other way takes the entry out.
 */
function useFindEntry() {
  const router = useRouter();
  const isMarked = useRouterState({
    select: (state) => state.location.state.find === true,
  });
  const opened = useRef(false);
  const isOpen = isMarked && opened.current;
  // The history outlives a reload, what was in the window does not.
  useEffect(() => {
    if (!isMarked || opened.current) return;
    void router.navigate({
      to: ".",
      search: true,
      hash: true,
      state: (previous) => ({
        ...previous,
        find: undefined,
        findCard: undefined,
      }),
      replace: true,
      resetScroll: false,
    });
  }, [isMarked, router]);
  const isClosing = useRef(false);
  if (!isOpen) isClosing.current = false;

  const show = useCallback(async () => {
    opened.current = true;
    if (router.history.location.state.find) return;
    await router.navigate({
      to: ".",
      search: true,
      hash: true,
      state: (previous) => ({ ...previous, find: true }),
      resetScroll: false,
    });
  }, [router]);
  const close = useCallback(() => {
    // Going back takes a moment, and twice would leave the page as well.
    if (isClosing.current || !router.history.location.state.find) return;
    isClosing.current = true;
    // The card lies on the results, as an entry of its own.
    router.history.go(router.history.location.state.findCard ? -2 : -1);
  }, [router]);
  return { isOpen, show, close };
}

/** Keeps a sheet at the bottom above the soft keyboard. */
function useAboveKeyboard() {
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const { style } = document.documentElement;
    const measure = () => {
      const below = window.innerHeight - view.height - view.offsetTop;
      style.setProperty("--keyboard", `${Math.max(0, Math.round(below))}px`);
    };
    measure();
    view.addEventListener("resize", measure);
    view.addEventListener("scroll", measure);
    return () => {
      view.removeEventListener("resize", measure);
      view.removeEventListener("scroll", measure);
      style.removeProperty("--keyboard");
    };
  }, []);
}

type Leaving = "page" | "lend" | "here";

type FindCard = { wish: boolean } & (
  | { start: CardStart }
  | { upload: string; pick?: CardStart }
);

/** Sends files on their way and says which are left out. */
function useTakeFiles(onStarted: (first: string) => void) {
  const { t, i18n } = useTranslation("add");
  const toast = useToast();
  const { data: session } = useQuery(sessionQuery);
  const isAdmin = session?.user.role === "admin";
  const latest = useRef(onStarted);
  latest.current = onStarted;
  return useCallback(
    (files: File[]) => {
      if (!isAdmin) return;
      const { ebooks, audiobooks, refused } = sortDropped(files);
      if (refused.length > 0) {
        const names = new Intl.ListFormat(i18n.language).format(
          refused.slice(0, 3).map((file) => file.name),
        );
        toast({
          message: t("file.leftOut", {
            count: refused.length,
            names: refused.length > 3 ? `${names}, …` : names,
          }),
          tone: "error",
        });
      }
      const ids = [
        ...ebooks.map((file) => startUpload({ kind: "ebook", files: [file] })),
        ...audiobooks.map((tracks) =>
          startUpload({ kind: "audiobook", files: tracks }),
        ),
      ];
      if (ids[0]) latest.current(ids[0]);
    },
    [isAdmin, t, i18n, toast],
  );
}

/**
 * Files dropped anywhere on the page. What takes a drop itself has said so, and
 * no drop of files leaves the page.
 */
function useFileDrop(take: (files: File[]) => void, isOpen: boolean) {
  const latest = useRef({ take, isOpen });
  latest.current = { take, isOpen };
  useEffect(() => {
    const onDrag = (event: DragEvent) => {
      const data = event.dataTransfer;
      if (!data?.types.includes("Files") || event.defaultPrevented) return;
      event.preventDefault();
      // Over another window the files would be for that one.
      const taken =
        latest.current.isOpen ||
        !document.querySelector(
          '[role="dialog"]:not([data-leaving], [data-player-full])',
        );
      data.dropEffect = taken ? "copy" : "none";
      if (event.type === "drop" && taken) {
        void droppedFiles(data).then((files) => latest.current.take(files));
      }
    };
    window.addEventListener("dragover", onDrag);
    window.addEventListener("drop", onDrag);
    return () => {
      window.removeEventListener("dragover", onDrag);
      window.removeEventListener("drop", onDrag);
    };
  }, []);
}

type WindowProps = {
  keep: KeepAdding;
  dirty: boolean;
  card: FindCard | undefined;
  onCard: (card: FindCard) => void;
  onCardBack: () => void;
  onTyped: (typed: boolean) => void;
  onFiles: (files: File[]) => void;
  choosing: string | undefined;
  onChoosing: (runId: string | undefined) => void;
  text: string;
  onText: (text: string) => void;
  wish: boolean;
  preset: FindOptions;
  closeFocus: () => HTMLElement | null | undefined;
  onLeave: (to: Leaving) => void;
};

function FindWindow({
  closeFocus,
  dirty,
  card,
  onCardBack,
  onTyped,
  keep,
  onFiles,
  choosing,
  onChoosing,
  preset,
  ...props
}: WindowProps) {
  const { t } = useTranslation("find");
  const navigate = useNavigate();
  const field = useRef<HTMLInputElement>(null);
  const hadCard = useRef(false);
  // Back on the results, which kept their words and the marked row.
  useEffect(() => {
    if (hadCard.current && !card) field.current?.focus();
    hadCard.current = card !== undefined;
  }, [card]);
  // Back to the results drops the card; closing asks by itself and goes further.
  const leaving = useBlocker({
    shouldBlockFn: ({ action }) => dirty && action === "BACK",
    enableBeforeUnload: false,
    withResolver: true,
  });
  return (
    <DialogContent
      title={t("title")}
      layout="top"
      bare
      initialFocus={field}
      closeFocus={closeFocus}
      dirty={dirty}
    >
      <div className={card ? "hidden" : "contents"}>
        <Results
          {...props}
          onFiles={onFiles}
          choosing={choosing}
          field={field}
          next={keep.on && keep.entries.length > 0}
        />
      </div>
      {card && (
        <Card
          card={card}
          own={card.wish ? "reading-list" : preset.own}
          startsReading={preset.start}
          keep={keep}
          onBack={onCardBack}
          // The results are for the next book.
          onKept={() => {
            props.onText("");
            onCardBack();
          }}
          onTyped={onTyped}
          onChoose={(runId) => {
            props.onText("");
            onChoosing(runId);
            onCardBack();
          }}
          onNext={(upload) => props.onCard({ upload, wish: false })}
          onOpenBook={(bookId) => {
            props.onLeave("page");
            void navigate({
              to: "/books/$bookId",
              params: { bookId },
              replace: true,
            });
          }}
        />
      )}
      <AddedTray tray={keep} field={field} />
      <DiscardQuestion
        open={leaving.status === "blocked"}
        onKeep={() => leaving.reset?.()}
        onDiscard={() => leaving.proceed?.()}
      />
    </DialogContent>
  );
}

function Card({
  card,
  own,
  startsReading,
  onChoose,
  onNext,
  ...shared
}: Omit<ComponentProps<typeof AddCard>, "start"> & {
  card: FindCard;
  onChoose: (runId: string) => void;
  onNext: (runId: string) => void;
}) {
  if ("upload" in card) {
    return (
      <FileCard
        {...shared}
        key={card.upload}
        runId={card.upload}
        pick={card.pick}
        onChoose={() => onChoose(card.upload)}
        onNext={onNext}
      />
    );
  }
  const { start } = card;
  return (
    <AddCard
      {...shared}
      key={
        "candidate" in start
          ? (start.candidate.isbn13 ?? start.candidate.title)
          : "by-hand"
      }
      start={start}
      own={own}
      startsReading={startsReading}
    />
  );
}

function Results({
  text,
  onText,
  wish,
  onLeave,
  onCard,
  field,
  next,
  onFiles,
  choosing,
}: Pick<
  WindowProps,
  "text" | "onText" | "wish" | "onLeave" | "onCard" | "onFiles" | "choosing"
> & {
  field: React.RefObject<HTMLInputElement | null>;
  next: boolean;
}) {
  const { t } = useTranslation([
    "find",
    "library",
    "people",
    "loans",
    "genres",
    "reading",
    "audiobooks",
    "add",
    "common",
  ]);
  const { t: tReading } = useTranslation("reading");
  useAboveKeyboard();
  const navigate = useNavigate();
  const found = useResults(text);
  const files = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const chosenFile = useUploadRuns().find(({ id }) => id === choosing);
  const commands = useCommands({
    upload: t("find:uploadFiles"),
    folder: t("find:uploadFolder"),
    hand: t("find:byHandRow"),
    lend: t("loans:lendBook"),
    goal: t("find:goal"),
    genres: t("genres:edit"),
  });
  const { catalogues } = found;

  const router = useRouter();
  const goTo = (to: NavigateOptions) => {
    // Going to the page one is on would put it into the history twice.
    const { href } = router.buildLocation(to);
    if (href === router.state.location.href) return onLeave("here");
    onLeave("page");
    void navigate({ ...to, replace: true });
  };
  /** Takes a book's start, for the file whose book is being chosen. */
  const toCard = (start: CardStart, wish: boolean) =>
    onCard(
      chosenFile
        ? { upload: chosenFile.id, pick: start, wish }
        : { start, wish },
    );
  const toBook = (bookId: string, title: string) => {
    if (chosenFile) {
      giveUploadTo(chosenFile.id, { id: bookId, title, undo: true });
      return onCard({ upload: chosenFile.id, wish: false });
    }
    goTo({ to: "/books/$bookId", params: { bookId } });
  };

  const run = (key: string) => {
    if (key === "retry") return found.retry();
    if (key === "lend") return onLeave("lend");
    if (key === "hand") {
      const isbn = normalizeIsbn(found.q);
      const byHand = isbn ? { isbn } : { title: found.q };
      return toCard({ byHand }, wish);
    }
    if (key === "upload") return files.current?.click();
    if (key === "folder") return folder.current?.click();
    if (key === "goal") return goTo({ to: "/journal" });
    goTo({ to: "/settings/genres" });
  };

  const cover = (book: {
    id: string;
    title: string;
    authors: string[];
    thumbnailUrl: string | null;
  }) => (
    <BookCover
      id={book.id}
      title={book.title}
      authors={book.authors}
      imageUrl={book.thumbnailUrl}
      size="spine"
      className="w-8 shrink-0"
    />
  );

  const where = (item: LibraryItem) => {
    if (item.lentTo !== null) {
      return t("library:shelves.hasIt", { name: item.lentTo });
    }
    const place = item.locationPath.filter(Boolean).at(-1);
    if (place) return place;
    if (item.copyCount > 0) return undefined;
    return t(item.ebook ? "find:where.ebook" : "find:where.audiobook");
  };

  const stands = (standing: Standing) => {
    switch (standing.text) {
      case "here":
        return standing.place;
      case "lent":
        return t("library:shelves.hasIt", { name: standing.person });
      case "borrowed":
        return t("add:where.borrowed", { person: standing.person });
      case "file":
        return t(`find:where.${standing.format}`);
    }
  };

  const row = (hit: Hit): Omit<PickItem, "key"> => {
    switch (hit.kind) {
      case "open": {
        const { book, page, time } = hit.item;
        const listens =
          book.audiobookFileId && (book.audiobookOnly || time !== null);
        return {
          label: book.title,
          note: book.authors.join(", "),
          picture: cover(book),
          count: listens
            ? t("audiobooks:listen")
            : (reachedText(
                {
                  page,
                  time,
                  pageCount: book.pageCount,
                  duration: book.duration,
                },
                placeTranslate(tReading),
              ) ?? undefined),
          choose: () => toBook(book.id, book.title),
        };
      }
      case "own":
      case "suggested":
        return {
          label: hit.item.title,
          note: hit.item.authors.join(", "),
          picture: cover(hit.item),
          count: where(hit.item),
          choose: () => toBook(hit.item.id, hit.item.title),
        };
      case "wished":
        return {
          label: hit.item.book.title,
          note: hit.item.book.authors.join(", "),
          picture: cover(hit.item.book),
          count: t("find:where.wishlist"),
          choose: () => toBook(hit.item.book.id, hit.item.book.title),
        };
      case "held":
        return {
          label: hit.book.title,
          note: hit.book.authors.join(", "),
          picture: cover(hit.book),
          count: stands(hit.standing),
          choose: () => toBook(hit.book.id, hit.book.title),
        };
      case "all":
        return {
          label: t("find:all", { count: hit.total }),
          accent: true,
          choose: () => goTo({ to: "/library", search: { q: found.q } }),
        };
      case "person": {
        const { id, name, member } = hit.person;
        return {
          label: name,
          picture: <Avatar id={id} name={name} className="size-8 text-sm" />,
          choose: () => goTo(member ? memberPage(id) : personPage(id)),
        };
      }
      case "offered": {
        const { candidate } = hit;
        const choose = () => toCard({ candidate }, hit.wish);
        // The second row for one ISBN.
        if (hit.isIsbn && hit.wish && !wish) {
          return { label: t("find:toWishlist"), accent: true, choose };
        }
        return {
          label: candidate.title,
          note: [candidate.authors.join(", "), candidate.publishedYear]
            .filter(Boolean)
            .join(", "),
          picture: (
            <BookCover
              id={candidate.isbn13 ?? candidate.title}
              title={candidate.title}
              authors={candidate.authors}
              imageUrl={candidate.coverPreviewUrl}
              size="spine"
              className="w-8 shrink-0"
            />
          ),
          count: `+ ${t("find:add")}`,
          choose,
        };
      }
      case "command": {
        const { key, label } = hit.command;
        const Icon = commandIcons[key] ?? Pencil;
        return {
          label:
            label ||
            (key === "retry"
              ? t("common:errors.retry")
              : t("find:enterByHand")),
          icon: <Icon aria-hidden size={18} className="shrink-0" />,
          choose: () => run(key),
        };
      }
    }
  };

  const headings: Record<Group["heading"], string> = {
    open: t("find:openBooks"),
    yours: t("find:yours"),
    people: t("people:title"),
    offered: t("find:addHeading"),
    didYouMean: t("library:didYouMean"),
    notListed: t("find:notListed"),
    silent: t("find:silent"),
    failed: t("find:ownFailed"),
    do: t("find:commands"),
  };

  const groups = findGroups({
    q: found.q,
    wish,
    open: found.open,
    owned: found.owned,
    total: found.total,
    wished: found.wished,
    wishes: found.wishes,
    ownFailed: found.failed,
    suggested: found.suggested,
    people: found.people,
    candidates: catalogues.candidates,
    catalogueSilent: catalogues.silent,
    settled: catalogues.settled,
    commands,
    held: found.held,
  });
  // Until one's own books are there for these words, those of before stay.
  // So do the rows under a press: a click is lost when its row moves away.
  const isPressing = usePressedRow();
  const last = useRef(groups);
  if (found.answered && !isPressing) last.current = groups;
  // For a file only a book is to be chosen, or typed by hand.
  const offered = chosenFile
    ? last.current.flatMap((group) => {
        const hits = group.hits.filter((hit) =>
          hit.kind === "command"
            ? hit.command.key === "hand" || hit.command.key === "retry"
            : hit.kind !== "all" && hit.kind !== "person",
        );
        return hits.length > 0 ? [{ ...group, hits }] : [];
      })
    : last.current;
  const shown: PickGroup[] = offered.map((group) => ({
    heading: headings[group.heading],
    items: group.hits.map((hit) => {
      const item = row(hit);
      return {
        ...item,
        key: hit.key,
        choose: found.answered ? item.choose : () => {},
      };
    }),
  }));

  const heldCount = groups
    .flatMap((group) => group.hits)
    .filter((hit) => hit.kind === "held").length;
  const offeredCount = groups.find((group) => group.heading === "offered")?.hits
    .length;
  const said = useSaid(
    found.q && found.answered && catalogues.settled
      ? [
          found.q,
          found.failed
            ? t("find:ownFailed")
            : t("find:mine", { count: found.total + heldCount }),
          offeredCount && t("find:toAdd", { count: offeredCount }),
          catalogues.silent && t("find:silent"),
        ]
          .filter(Boolean)
          .join(", ")
      : null,
  );

  return (
    <>
      <FileInput
        ref={files}
        accept={`${ebookTypes},${audioTypes}`}
        multiple
        onFiles={onFiles}
      />
      <FileInput ref={folder} webkitdirectory="" onFiles={onFiles} />
      <PickList
        label={t("find:title")}
        above={
          chosenFile && (
            <p className="text-sm [overflow-wrap:anywhere]">
              {t("add:file.goesWithChosen", { name: chosenFile.name })}
            </p>
          )
        }
        search={{
          label: t("find:title"),
          placeholder: next ? t("add:keep.next") : t("find:field"),
          value: text,
          onChange: onText,
          inputRef: field,
          enterKeyHint: "search",
          large: true,
          maxLength: 200,
        }}
        // A scanner presses Enter before the answer to its ISBN is there.
        waits={
          parseBookQuery(found.q)?.kind === "isbn" &&
          !(found.answered && catalogues.settled)
        }
        groups={shown}
        holdsMark={found.answered}
        empty={
          catalogues.looking && (
            <>
              <Ring phase="working" />
              {t("find:searching")}
            </>
          )
        }
      />
      <p aria-live="polite" className="sr-only">
        {said}
      </p>
    </>
  );
}

/** Whether a row is held down. */
function usePressedRow() {
  const [pressed, setPressed] = useState(false);
  useEffect(() => {
    const press = ({ target }: PointerEvent) => {
      if (target instanceof Element && target.closest('[role="option"]')) {
        setPressed(true);
      }
    };
    // The click comes after the release, and needs the row where it was.
    const release = () => setTimeout(() => setPressed(false));
    window.addEventListener("pointerdown", press);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    return () => {
      window.removeEventListener("pointerdown", press);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
    };
  }, []);
  return pressed;
}

/** Opened by its command; a choice made twice counts both times. */
function FileInput({
  onFiles,
  ...props
}: ComponentProps<"input"> & {
  onFiles: (files: File[]) => void;
  webkitdirectory?: string;
}) {
  return (
    <input
      {...props}
      type="file"
      hidden
      onChange={(event) => {
        onFiles([...(event.target.files ?? [])]);
        event.target.value = "";
      }}
    />
  );
}

const saidAfterMs = 1000;

/** What was found, once typing rests. */
function useSaid(words: string | null) {
  const [said, setSaid] = useState("");
  useEffect(() => {
    setSaid("");
    if (words === null) return;
    const timer = setTimeout(() => setSaid(words), saidAfterMs);
    return () => clearTimeout(timer);
  }, [words]);
  return said;
}

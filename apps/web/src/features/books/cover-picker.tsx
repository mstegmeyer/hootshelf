import { useQuery } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import {
  type ChangeEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { Dialog, DialogContent } from "../../components/ui/dialog";
import { FormError } from "../../components/ui/field";
import { ApiError } from "../../lib/api";
import { cn } from "../../lib/cn";
import { useErrorMessage } from "../../lib/use-error-message";
import { useBookErrorMessage } from "./book-form";
import { coverPreview, coverTypes } from "./cover-file";
import { coversQuery } from "./queries";

/** A catalogue's cover, or an image of the user's own. */
export type PickedCover = { url: string; previewUrl: string } | { file: File };

/** The keys of the two covers that no catalogue address names. */
const current = "current";
const ownImage = "own";

/** A cover as the button that opens the picker, with a pencil on it. */
export function CoverButton({
  label,
  badgeClassName,
  travels,
  onClick,
  children,
}: {
  /** The book, where there are several on a page. */
  label?: string;
  /** The book's id where the cover moves here from a list, with its badge. */
  travels?: string;
  /** Size and place of the badge. */
  badgeClassName: string;
  onClick: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation("books");
  return (
    <button
      type="button"
      aria-label={label ? `${t("covers.title")}: ${label}` : t("covers.title")}
      onClick={onClick}
      className="relative shrink-0 cursor-pointer self-start text-left"
    >
      {/* On its way the cover takes no click, but the button around it does. */}
      <span data-travels={travels} className="relative block">
        {children}
        <span
          aria-hidden
          className={cn(
            "absolute flex items-center justify-center rounded-full bg-white text-[#1f6b52] shadow-md",
            badgeClassName,
          )}
        >
          <Pencil className="size-1/2" />
        </span>
      </span>
    </button>
  );
}

type PickerProps = {
  isbns: string[];
  language: string | null;
  /** The book's, to search by when no ISBN gives a cover. */
  title: string;
  authors: string[];
  /**
   * The saved book's cover, or what a lookup suggests; `url` is the catalogue
   * address of the latter.
   */
  currentCover: { previewUrl: string; url?: string | null } | null;
  /** The book is in the library, so `currentCover` is its own. */
  saved?: boolean;
  /** What was picked before for a book that is not added yet. */
  picked?: PickedCover;
  /** Whether an image of the user's own can be taken. */
  canUpload?: boolean;
  pending?: boolean;
  /** Why the picked cover was not saved. */
  error?: Error | null;
  /** Nothing picked: back to the current cover. */
  onUse: (cover: PickedCover | undefined) => void;
};

/** "Choose cover": the catalogues' covers for the book, or an own image. */
export function CoverPicker({
  open,
  onOpenChange,
  ...props
}: PickerProps & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation("books");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={t("covers.title")}
        className="max-w-[484px] overflow-hidden"
      >
        <Picker {...props} onCancel={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function Picker({
  isbns,
  language,
  title,
  authors,
  currentCover,
  saved = false,
  picked,
  canUpload = true,
  pending = false,
  error,
  onUse,
  onCancel,
}: PickerProps & { onCancel: () => void }) {
  const { t } = useTranslation(["books", "common"]);
  const errorMessage = useErrorMessage();
  const saveErrorMessage = useBookErrorMessage();
  const covers = useQuery(coversQuery(isbns, language, title, authors[0]));
  const initial = !picked ? current : "url" in picked ? picked.url : ownImage;
  const [selected, setSelected] = useState(initial);
  const [own, setOwn] = useState<{ file: File; previewUrl: string }>();
  const [refused, setRefused] = useState(false);
  const [broken, setBroken] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const yoursId = useId();
  const othersId = useId();

  const take = async (file: File) => {
    const previewUrl = await coverPreview(file);
    setRefused(!previewUrl);
    if (!previewUrl) return;
    setOwn({ file, previewUrl });
    setSelected(ownImage);
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: only on mount
  useEffect(() => {
    if (picked && "file" in picked) void take(picked.file);
  }, []);
  useEffect(
    () => () => {
      if (own) URL.revokeObjectURL(own.previewUrl);
    },
    [own],
  );

  const items = (covers.data?.items ?? []).filter(
    (item) => item.url !== currentCover?.url && !broken.includes(item.url),
  );
  const sameEdition = items.filter((item) => item.sameEdition);
  const shownCurrent =
    currentCover && !broken.includes(current) ? currentCover : null;
  const otherEditions = items.filter((item) => !item.sameEdition);
  const choice = (
    key: string,
    previewUrl: string,
    lines: (string | number)[],
    label = lines.join(", "),
  ) => (
    <li key={key}>
      <button
        type="button"
        aria-pressed={selected === key}
        aria-label={label}
        onClick={() => setSelected(key)}
        className="flex w-full cursor-pointer flex-col gap-1.5 text-left"
      >
        <img
          src={previewUrl}
          alt=""
          onError={() => setBroken((keys) => [...keys, key])}
          className={cn(
            "aspect-[2/3] w-full rounded bg-sidebar object-contain",
            selected === key &&
              "ring-[3px] ring-accent ring-offset-2 ring-offset-surface",
          )}
        />
        <span className="flex flex-col text-[13px] leading-[18px]">
          <span className="font-semibold">{lines[0]}</span>
          <span className="text-ink-muted">{lines[1]}</span>
        </span>
      </button>
    </li>
  );
  const catalogueCover = (item: (typeof items)[number]) => {
    const source = t(`sources.${item.source}`);
    const year = item.publishedYear;
    return choice(
      item.url,
      item.previewUrl,
      item.sameEdition
        ? [source, t("covers.yourIsbn")]
        : year
          ? [year, source]
          : [source],
      year
        ? t("covers.optionYear", { source, year })
        : t("covers.option", { source }),
    );
  };

  const use = () => {
    if (selected === current) return onUse(undefined);
    if (selected === ownImage) return own && onUse({ file: own.file });
    const item = items.find((found) => found.url === selected);
    if (item) onUse({ url: item.url, previewUrl: item.previewUrl });
  };
  const unchanged =
    selected === initial &&
    (selected !== ownImage ||
      (picked !== undefined && "file" in picked && picked.file === own?.file));
  const grid = "grid grid-cols-3 gap-x-4 gap-y-3";
  const heading = "mb-2 font-semibold text-sm";

  return (
    <>
      <div className="-m-1.5 flex min-h-0 flex-col gap-4 overflow-y-auto p-1.5">
        {(shownCurrent ||
          own ||
          sameEdition.length > 0 ||
          covers.isLoading) && (
          <section aria-labelledby={yoursId}>
            <h3 id={yoursId} className={heading}>
              {t("covers.yourEdition")}
            </h3>
            <ul className={grid}>
              {shownCurrent &&
                choice(
                  current,
                  shownCurrent.previewUrl,
                  saved
                    ? [t("covers.current"), t("covers.inLibrary")]
                    : [t("covers.suggested"), t("covers.fromLookup")],
                )}
              {own && choice(ownImage, own.previewUrl, [t("covers.ownImage")])}
              {sameEdition.map(catalogueCover)}
              {covers.isLoading && (
                <li>
                  <span role="status" className="sr-only">
                    {t("covers.searching")}
                  </span>
                  <div
                    aria-hidden
                    className="aspect-[2/3] w-full animate-pulse rounded bg-sidebar"
                  />
                </li>
              )}
            </ul>
          </section>
        )}
        {otherEditions.length > 0 && (
          <section aria-labelledby={othersId}>
            <h3 id={othersId} className={heading}>
              {covers.data?.byTitle
                ? t("covers.possiblyOtherEdition")
                : t("covers.otherEditions")}
            </h3>
            <ul className={grid}>{otherEditions.map(catalogueCover)}</ul>
          </section>
        )}
        {covers.data && items.length === 0 && (
          <p role="status" className="text-ink-muted text-sm">
            {covers.data.incomplete
              ? t("lookup.unavailable")
              : t("covers.noneFound")}
          </p>
        )}
        {covers.error && <FormError>{errorMessage(covers.error)}</FormError>}
      </div>
      {refused && <FormError>{t("form.imageInvalid")}</FormError>}
      {error && (
        <FormError>
          {error instanceof ApiError && error.code === "metadata_unavailable"
            ? t("covers.failed")
            : saveErrorMessage(error)}
        </FormError>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <input
          ref={input}
          type="file"
          accept={coverTypes}
          hidden
          aria-label={t("covers.upload")}
          onChange={(event: ChangeEvent<HTMLInputElement>) => {
            const file = event.target.files?.[0];
            // Picking the same file again must count as a change.
            event.target.value = "";
            if (file) void take(file);
          }}
        />
        {canUpload && (
          <Button variant="secondary" onClick={() => input.current?.click()}>
            {t("covers.upload")}
          </Button>
        )}
        <div className="ml-auto flex gap-2">
          <Button variant="ghost" onClick={onCancel}>
            {t("common:form.cancel")}
          </Button>
          <Button onClick={use} disabled={unchanged} pending={pending}>
            {t("covers.use")}
          </Button>
        </div>
      </div>
    </>
  );
}

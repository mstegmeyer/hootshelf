import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Headphones } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTrigger,
} from "../../components/ui/dialog";
import { FormError } from "../../components/ui/field";
import { useFormat } from "../../lib/format";
import { useErrorMessage } from "../../lib/use-error-message";
import {
  attachUpload,
  type BookDetail,
  type FileDetail,
  refreshCatalogue,
  removeFile,
} from "../books/queries";
import type { StagedAudiobook } from "../uploads/queries";
import { discardUpload, forgetUpload } from "../uploads/upload";
import { AddAudiobook, AudiobookError } from "./add-audiobook";
import { ListenButton } from "./listen-button";
import { usePlayer } from "./player";
import { audiobookOf } from "./queries";

const rowButton =
  "h-11 rounded-[10px] px-3.5 text-[15px] md:h-9 md:rounded-lg md:text-sm";

/** The book's audiobook, with its length and removal. */
export function AudiobookSection({
  book,
  titleClass,
}: {
  book: BookDetail;
  titleClass: string;
}) {
  const { t } = useTranslation("audiobooks");
  const audiobook = audiobookOf(book);
  const [adding, setAdding] = useState(false);

  return (
    <section
      aria-labelledby="audiobook-title"
      className="flex flex-col gap-2 md:gap-3"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="audiobook-title" className={titleClass}>
          {t("section.title")}
        </h2>
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="h-11 cursor-pointer px-2 font-semibold text-accent text-sm hover:text-accent-hover md:h-[34px]"
        >
          {audiobook ? t("section.replace") : t("section.add")}
        </button>
      </div>
      {audiobook ? (
        <ul className="rounded-xl border border-border bg-surface">
          <AudiobookRow book={book} file={audiobook} />
        </ul>
      ) : (
        <p className="rounded-xl border border-border border-dashed bg-surface px-4 py-6 text-center text-ink-muted text-sm">
          {t("section.none")}
        </p>
      )}
      <AddAudiobookDialog
        book={book}
        replacing={audiobook !== undefined}
        open={adding}
        onOpenChange={setAdding}
      />
    </section>
  );
}

/** Takes an audiobook for this book, asking first when it has one already. */
function AddAudiobookDialog({
  book,
  replacing,
  open,
  onOpenChange,
}: {
  book: BookDetail;
  replacing: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation(["audiobooks", "common"]);
  const queryClient = useQueryClient();
  const player = usePlayer();
  const [staged, setStaged] = useState<StagedAudiobook>();
  const attach = useMutation({
    mutationFn: ({ id, replace }: { id: string; replace: boolean }) =>
      attachUpload(book.id, id, replace),
    onSuccess: async (attached, { id, replace }) => {
      forgetUpload(id);
      if (replace && player.playing?.bookId === book.id) {
        const wasPlaying = player.isPlaying;
        await player.close();
        if (wasPlaying) void player.open(book, attached.id);
      }
      await refreshCatalogue(queryClient);
      close(false);
    },
  });

  const close = (next: boolean) => {
    onOpenChange(next);
    if (!next) {
      // An upload that was not attached is not needed any more.
      if (staged && !attach.isSuccess) {
        forgetUpload(staged.id);
        void discardUpload(staged.id);
      }
      setStaged(undefined);
      attach.reset();
    }
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent
        title={t("add.title")}
        closeLabel={t("common:form.cancel")}
      >
        {staged ? (
          <>
            <h3 className="font-semibold text-base">{t("add.replaceTitle")}</h3>
            <p className="text-sm">{t("add.replaceText")}</p>
            <AudiobookError error={attach.error} />
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="secondary" onClick={() => close(false)}>
                {t("common:form.cancel")}
              </Button>
              <Button
                disabled={attach.isPending}
                onClick={() => attach.mutate({ id: staged.id, replace: true })}
              >
                {t("section.replace")}
              </Button>
            </div>
          </>
        ) : (
          <>
            <AddAudiobook
              onStaged={(found) => {
                if (replacing) setStaged(found);
                else attach.mutate({ id: found.id, replace: false });
              }}
              onOpenBook={() => close(false)}
            />
            <AudiobookError error={attach.error} />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function AudiobookRow({ book, file }: { book: BookDetail; file: FileDetail }) {
  const { t } = useTranslation("audiobooks");
  const format = useFormat();
  const facts = [
    t("file.tracks", { count: file.tracks ?? 0 }),
    format.length(file.duration ?? 0),
    format.fileSize(file.size),
  ];
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2.5 px-3.5 py-3 md:px-4 md:py-3.5">
      <Headphones
        aria-hidden
        size={22}
        strokeWidth={1.75}
        className="shrink-0 text-ink-muted"
      />
      <div className="flex min-w-0 flex-[1_1_220px] flex-col gap-0.5">
        <span className="font-semibold text-[15px] leading-5 md:text-sm">
          {facts.join(" · ")}
        </span>
        <span className="text-[13px] text-ink-muted leading-[18px] [overflow-wrap:anywhere]">
          {file.path}
        </span>
        {file.missing && (
          <span className="font-medium text-[13px] text-danger leading-[18px]">
            {t("file.missing")}
          </span>
        )}
      </div>
      <div className="flex gap-2">
        {!file.missing && (
          <ListenButton book={book} fileId={file.id} className={rowButton} />
        )}
        <RemoveAudiobookDialog book={book} file={file} />
      </div>
    </li>
  );
}

function RemoveAudiobookDialog({
  book,
  file,
}: {
  book: BookDetail;
  file: FileDetail;
}) {
  const { t } = useTranslation(["audiobooks", "common"]);
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const player = usePlayer();
  const [open, setOpen] = useState(false);
  const remove = useMutation({
    mutationFn: () => removeFile(file.id),
    onSuccess: async ({ bookKept }) => {
      if (player.playing?.fileId === file.id) await player.close();
      if (!bookKept) await navigate({ to: "/library", replace: true });
      await refreshCatalogue(queryClient);
      setOpen(false);
    },
  });
  const last = book.copies.length === 0 && book.files.length === 1;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary" className={rowButton}>
          {t("remove.submit")}
        </Button>
      </DialogTrigger>
      <DialogContent
        title={t("remove.title")}
        closeLabel={t("common:form.cancel")}
      >
        <p className="text-sm">{last ? t("remove.last") : t("remove.text")}</p>
        <FormError>
          {remove.error ? errorMessage(remove.error) : undefined}
        </FormError>
        <div className="flex flex-wrap justify-end gap-2">
          <DialogClose asChild>
            <Button variant="secondary">{t("common:form.cancel")}</Button>
          </DialogClose>
          <Button disabled={remove.isPending} onClick={() => remove.mutate()}>
            {t("remove.submit")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

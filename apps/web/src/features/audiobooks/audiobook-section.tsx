import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, rowButton } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogTrigger,
} from "../../components/ui/dialog";
import { useToast } from "../../components/ui/toast";
import { fileName } from "../../lib/file-name";
import { useFormat } from "../../lib/format";
import { FormatIcon } from "../books/format-icon";
import {
  attachUpload,
  type BookDetail,
  type FileDetail,
  refreshCatalogue,
} from "../books/queries";
import { RemoveFileDialog } from "../books/remove-file-dialog";
import type { StagedAudiobook } from "../uploads/queries";
import { discardUpload, forgetUpload } from "../uploads/upload";
import { UploadError } from "../uploads/upload-error";
import { AddAudiobook } from "./add-audiobook";
import { ListenButton } from "./listen-button";
import { usePlayer } from "./player";
import { audiobookOf } from "./queries";

/**
 * The book's audiobook, with its length and removal. Without one the page
 * has an "Add audiobook" button instead.
 */
export function AudiobookSection({
  book,
  titleClass,
}: {
  book: BookDetail;
  titleClass: string;
}) {
  const { t } = useTranslation("audiobooks");
  const audiobook = audiobookOf(book);
  if (!audiobook) return null;

  return (
    <section
      aria-labelledby="audiobook-title"
      className="flex flex-col gap-2 md:gap-3"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="audiobook-title" className={titleClass}>
          {t("section.title")}
        </h2>
        <AddAudiobookDialog
          book={book}
          trigger={
            <button
              type="button"
              className="h-11 cursor-pointer px-2 font-semibold text-accent text-sm hover:text-accent-hover md:h-[34px]"
            >
              {t("section.replace")}
            </button>
          }
        />
      </div>
      <ul className="rounded-xl border border-border bg-surface">
        <AudiobookRow book={book} file={audiobook} />
      </ul>
    </section>
  );
}

/** Takes an audiobook for this book, asking first when it has one already. */
export function AddAudiobookDialog({
  book,
  trigger,
}: {
  book: BookDetail;
  trigger: ReactNode;
}) {
  const { t } = useTranslation(["audiobooks", "common"]);
  const queryClient = useQueryClient();
  const player = usePlayer();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const replacing = audiobookOf(book) !== undefined;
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
      toast({ message: t(replace ? "add.replaced" : "add.added") });
      await refreshCatalogue(queryClient);
      close(false);
    },
  });

  const close = (next: boolean) => {
    setOpen(next);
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
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent title={t("add.title")}>
        {staged ? (
          <>
            <h3 className="font-semibold text-base">{t("add.replaceTitle")}</h3>
            <p className="text-sm">{t("add.replaceText")}</p>
            <UploadError kind="audiobook" error={attach.error} />
            <DialogFooter>
              <Button
                disabled={attach.isPending}
                onClick={() => attach.mutate({ id: staged.id, replace: true })}
              >
                {t("section.replace")}
              </Button>
              <Button variant="secondary" onClick={() => close(false)}>
                {t("common:form.cancel")}
              </Button>
            </DialogFooter>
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
            <UploadError kind="audiobook" error={attach.error} />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function AudiobookRow({ book, file }: { book: BookDetail; file: FileDetail }) {
  const { t } = useTranslation("audiobooks");
  const format = useFormat();
  const player = usePlayer();
  const last = book.copies.length === 0 && book.files.length === 1;
  const facts = [
    t("file.tracks", { count: file.tracks ?? 0 }),
    format.length(file.duration ?? 0),
    format.fileSize(file.size),
  ];
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2.5 px-3.5 py-3 md:px-4 md:py-3.5">
      <FormatIcon
        format="audiobook"
        size={22}
        strokeWidth={1.75}
        className="text-ink-muted"
      />
      <div className="flex min-w-0 flex-[1_1_220px] flex-col gap-0.5">
        <span className="font-semibold text-[15px] leading-5 md:text-sm">
          {facts.join(" · ")}
        </span>
        <span
          title={file.path}
          className="text-[13px] text-ink-muted leading-[18px] [overflow-wrap:anywhere]"
        >
          {fileName(file.path)}
        </span>
        {file.missing && (
          <span className="font-medium text-[13px] text-danger leading-[18px]">
            {t("file.missing")}
          </span>
        )}
      </div>
      <div className="flex items-center gap-2">
        {!file.missing && (
          <ListenButton book={book} fileId={file.id} className={rowButton} />
        )}
        <RemoveFileDialog
          book={book}
          file={file}
          trigger={t("remove.submit")}
          title={t("remove.title")}
          text={last ? t("remove.last") : t("remove.text")}
          submit={t("remove.submit")}
          onRemoved={async () => {
            if (player.playing?.fileId === file.id) await player.close();
          }}
        />
      </div>
    </li>
  );
}

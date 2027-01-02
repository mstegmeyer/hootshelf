import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
} from "../../components/ui/dialog";
import { DropdownMenuItem } from "../../components/ui/dropdown-menu";
import { useToast } from "../../components/ui/toast";
import { cn } from "../../lib/cn";
import { fileName } from "../../lib/file-name";
import { useFormat } from "../../lib/format";
import { useErrorMessage } from "../../lib/use-error-message";
import { useHoldContents } from "../books/hold-removal";
import { dangerItem, ListRow, rowDetail } from "../books/list-row";
import {
  attachUpload,
  type BookDetail,
  type FileDetail,
  refreshCatalogue,
} from "../books/queries";
import { heldFile } from "../books/removal";
import { RemoveFileDialog } from "../books/remove-file-dialog";
import { useSendRemoval, useTranscript } from "../transcripts/queries";
import { TranscriptDialog } from "../transcripts/transcript-dialog";
import { askForLineSearch } from "../transcripts/transcript-view";
import type { StagedAudiobook } from "../uploads/queries";
import { discardUpload, forgetUpload } from "../uploads/upload";
import { UploadError } from "../uploads/upload-error";
import { startUpload, useUploadRuns } from "../uploads/upload-runs";
import { AddAudiobook } from "./add-audiobook";
import { usePlayer } from "./player";
import { audiobookOf } from "./queries";

/** Takes an audiobook for this book, asking first when it has one already. */
export function AddAudiobookDialog({
  book,
  closeFocus,
  onClose,
}: {
  book: BookDetail;
  closeFocus: () => HTMLElement | null;
  onClose: () => void;
}) {
  const { t } = useTranslation(["audiobooks", "transcripts", "uploads"]);
  const queryClient = useQueryClient();
  const player = usePlayer();
  const toast = useToast();
  const sendRemoval = useSendRemoval();
  const existing = audiobookOf(book);
  const replacing = existing !== undefined;
  const [staged, setStaged] = useState<StagedAudiobook>();
  // Chosen files whose upload waits for the yes to replacing.
  const [asked, setAsked] = useState<File[]>();
  const upload = (files: File[], replaces?: string) => {
    startUpload({
      kind: "audiobook",
      files,
      book: { id: book.id, title: book.title, replaces },
      before: existing && (() => sendRemoval(existing.id)),
    });
    onClose();
  };
  const attach = useMutation({
    mutationFn: async ({ id, replace }: { id: string; replace: boolean }) => {
      if (existing) await sendRemoval(existing.id);
      return attachUpload(book.id, id, replace);
    },
    onSuccess: async (attached, { id, replace }) => {
      forgetUpload(id);
      if (replace && player.playing?.bookId === book.id) {
        const wasPlaying = player.isPlaying;
        await player.close();
        if (wasPlaying) void player.open(book, attached.id);
      }
      toast({ message: t(replace ? "add.replaced" : "add.added") });
      await refreshCatalogue(queryClient);
      onClose();
    },
  });

  const close = () => {
    // An upload that was not attached is not needed any more.
    if (staged && !attach.isSuccess) {
      forgetUpload(staged.id);
      void discardUpload(staged.id);
    }
    onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent
        title={
          staged || asked
            ? t("uploads:replace.audiobook", { title: book.title })
            : t("add.title")
        }
        closeFocus={closeFocus}
      >
        {staged || asked ? (
          <>
            <div className="flex flex-col gap-1 text-sm">
              <p>{t("add.replaceText")}</p>
              <p>{t("transcripts:replaceAudiobook")}</p>
            </div>
            <UploadError kind="audiobook" error={attach.error} />
            <DialogFooter>
              <Button
                pending={attach.isPending}
                onClick={() => {
                  if (asked) upload(asked, existing?.id);
                  else if (staged)
                    attach.mutate({ id: staged.id, replace: true });
                }}
              >
                {t("section.replace")}
              </Button>
              <Button variant="secondary" onClick={close}>
                {t("uploads:replace.keep")}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <AddAudiobook
              onFiles={(files) => {
                if (replacing) setAsked(files);
                else upload(files);
              }}
              onStaged={(found) => {
                if (replacing) setStaged(found);
                else attach.mutate({ id: found.id, replace: false });
              }}
              onOpenBook={close}
            />
            <UploadError kind="audiobook" error={attach.error} />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/**
 * The book's audiobook. The page's header plays it, so the row has only its
 * "…".
 */
export function AudiobookRow({
  book,
  file,
}: {
  book: BookDetail;
  file: FileDetail;
}) {
  const { t } = useTranslation(["audiobooks", "books", "transcripts"]);
  const format = useFormat();
  const player = usePlayer();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const [dialog, setDialog] = useState<"transcript" | "replace" | "remove">();
  const menu = useRef<HTMLButtonElement>(null);
  const isUploading = useUploadRuns().some(
    (run) =>
      run.bookId === book.id &&
      run.kind === "audiobook" &&
      run.state === "running",
  );
  const { mustStay } = useHoldContents(book);
  const transcript = useTranscript(file.id);
  const close = () => setDialog(undefined);
  const searchLines = async () => {
    const isPlayingThis = player.playing?.fileId === file.id;
    if (isPlayingThis && player.isPlaying) player.toggle();
    try {
      // Not for a book that another one has overtaken.
      const isOpen = await player.open(book, file.id, { autoplay: false });
      if (isOpen) askForLineSearch(file.id);
    } catch (error) {
      toast({ message: errorMessage(error as Error) });
    }
  };
  const last = book.copies.length === 0 && book.files.length === 1;
  const facts = [
    t("file.tracks", { count: file.tracks ?? 0 }),
    format.length(file.duration ?? 0),
    format.fileSize(file.size),
  ];
  return (
    <>
      <ListRow
        format="audiobook"
        name={t("books:audiobook.title")}
        menuRef={menu}
        menu={
          <>
            {transcript && (
              <DropdownMenuItem onSelect={() => void searchLines()}>
                {t("transcripts:searchLine")}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onSelect={() => setDialog("transcript")}>
              {t(
                transcript === null ? "transcripts:add" : "transcripts:manage",
              )}
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={isUploading}
              onSelect={() => setDialog("replace")}
            >
              {t("books:contents.newVersion")}
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={mustStay(heldFile(file.id))}
              className={dangerItem}
              onSelect={() => setDialog("remove")}
            >
              {t("remove.action")}
            </DropdownMenuItem>
          </>
        }
      >
        <span className={rowDetail}>{facts.join(" · ")}</span>
        <span
          title={file.path}
          className={cn(rowDetail, "[overflow-wrap:anywhere]")}
        >
          {fileName(file.path)}
        </span>
        {file.missing && (
          <span className="font-medium text-[13px] text-danger leading-[18px]">
            {t("file.missing")}
          </span>
        )}
      </ListRow>
      {dialog === "transcript" && (
        <TranscriptDialog
          book={{
            fileId: file.id,
            title: book.title,
            language: book.language,
          }}
          closeFocus={() => menu.current}
          onClose={close}
        />
      )}
      {dialog === "replace" && (
        <AddAudiobookDialog
          book={book}
          closeFocus={() => menu.current}
          onClose={close}
        />
      )}
      {dialog === "remove" && (
        <RemoveFileDialog
          book={book}
          file={file}
          onClose={close}
          title={t("remove.title")}
          text={last ? t("remove.last") : t("remove.text")}
          submit={t("remove.submit")}
          onRemoved={async () => {
            if (player.playing?.fileId === file.id) await player.close();
          }}
        />
      )}
    </>
  );
}

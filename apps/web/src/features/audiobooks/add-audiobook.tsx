import { useMutation, useQuery } from "@tanstack/react-query";
import { Headphones } from "lucide-react";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  Button,
  PlainButton,
  ringOverRowIcon,
} from "../../components/ui/button";
import { ApiError } from "../../lib/api";
import { cn } from "../../lib/cn";
import { useFormat } from "../../lib/format";
import {
  importQuery,
  type Staged,
  type StagedAudiobook,
  stageImport,
} from "../uploads/queries";
import { audioTypes } from "../uploads/upload";
import { UploadError } from "../uploads/upload-error";

/** The audiobook an upload holds; audio files never make an e-book. */
function audiobook(staged: Staged): StagedAudiobook {
  if (staged.kind !== "audiobook") {
    throw new ApiError(400, "unsupported_file", "Not an audiobook");
  }
  return staged;
}

/** The ways to bring an audiobook in; each ends in a staged audiobook. */
export function AddAudiobook({
  onStaged,
  onFiles,
  onOpenBook,
}: {
  /** An entry of the import folder was read. */
  onStaged: (staged: StagedAudiobook) => void;
  /** Takes the chosen files, which the caller uploads. */
  onFiles: (files: File[]) => void;
  onOpenBook?: () => void;
}) {
  const { t } = useTranslation("audiobooks");
  const format = useFormat();
  const { data: items } = useQuery(importQuery);
  const filesInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const stage = useMutation({
    mutationFn: async (name: string) => audiobook(await stageImport(name)),
    onSuccess: onStaged,
  });
  const choose = (input: HTMLInputElement) => {
    const files = [...(input.files ?? [])];
    input.value = "";
    if (files.length > 0) onFiles(files);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            blocked={stage.isPending}
            onClick={() => filesInput.current?.click()}
          >
            {t("add.chooseFiles")}
          </Button>
          <Button
            variant="secondary"
            blocked={stage.isPending}
            onClick={() => folderInput.current?.click()}
          >
            {t("add.chooseFolder")}
          </Button>
        </div>
        <p className="text-[13px] text-ink-muted leading-[18px]">
          {t("add.hint")}
        </p>
        <input
          ref={filesInput}
          type="file"
          multiple
          accept={audioTypes}
          aria-label={t("add.chooseFiles")}
          hidden
          onChange={(event) => choose(event.target)}
        />
        <input
          ref={folderInput}
          type="file"
          multiple
          aria-label={t("add.chooseFolder")}
          hidden
          {...{ webkitdirectory: "" }}
          onChange={(event) => choose(event.target)}
        />
      </div>
      <div className="flex flex-col gap-2">
        <h4 className="font-semibold text-[13px] leading-[18px]">
          {t("add.fromImport")}
        </h4>
        {items?.length === 0 && (
          <p className="text-[13px] text-ink-muted leading-[18px]">
            {t("add.importEmpty")}
          </p>
        )}
        {items && items.length > 0 && (
          <ul className="rounded-xl border border-border bg-surface">
            {items.map((item) => (
              <li
                key={item.name}
                className="border-border border-t first:border-t-0"
              >
                <PlainButton
                  pending={stage.isPending && stage.variables === item.name}
                  blocked={stage.isPending}
                  onClick={() => stage.mutate(item.name)}
                  className={cn(
                    "flex w-full cursor-pointer items-center gap-3 px-3.5 py-3 text-left hover:bg-raised",
                    ringOverRowIcon,
                  )}
                >
                  <Headphones
                    aria-hidden
                    size={20}
                    strokeWidth={1.75}
                    className="shrink-0 text-ink-muted"
                  />
                  <span className="flex min-w-0 flex-col">
                    <span className="font-semibold text-sm [overflow-wrap:anywhere]">
                      {item.name}
                    </span>
                    <span className="text-[13px] text-ink-muted leading-[18px]">
                      {[
                        t("file.tracks", { count: item.files }),
                        format.length(item.duration),
                        format.fileSize(item.size),
                      ].join(" · ")}
                    </span>
                  </span>
                </PlainButton>
              </li>
            ))}
          </ul>
        )}
      </div>
      {stage.isPending && (
        <p role="status" className="text-ink-muted text-sm">
          {t("add.reading")}
        </p>
      )}
      <UploadError
        kind="audiobook"
        error={stage.error}
        onOpenBook={onOpenBook}
      />
    </div>
  );
}

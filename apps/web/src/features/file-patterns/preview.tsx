import { defaultPatterns, type FilePatterns } from "@hootshelf/core";
import { ChevronDown, FileText, Folder } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { cn } from "../../lib/cn";
import { lastValid, previewTree } from "./preview-tree";

function Tree({
  root,
  patterns,
}: {
  root: "ebook" | "audiobook";
  patterns: FilePatterns;
}) {
  const { t } = useTranslation("file-patterns");
  const id = useId();
  return (
    <div className="min-w-0 rounded-[10px] bg-sidebar p-3">
      <h2 id={id} className="mb-1 font-semibold text-[13px] leading-[18px]">
        /{root}
      </h2>
      <ul aria-labelledby={id} className="text-sm">
        {previewTree(patterns, root).map((row, index) => (
          <li
            // biome-ignore lint/suspicious/noArrayIndexKey: names repeat, and the rows hold no state
            key={index}
            className="flex items-start gap-2 py-1"
            style={{ paddingLeft: row.depth * 20 }}
          >
            {row.folder ? (
              <Folder
                aria-hidden
                size={16}
                className="mt-0.5 shrink-0 text-accent"
              />
            ) : (
              <FileText
                aria-hidden
                size={16}
                className="mt-0.5 shrink-0 text-ink-muted"
              />
            )}
            <span className="min-w-0 wrap-anywhere">
              {row.name}
              <span className="text-[13px] text-ink-muted">
                {row.noSeries && ` ${t("noSeries")}`}
                {row.more > 0 && ` ${t("more", { count: row.more })}`}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The button and, below it, the sample books. Goes into a wrapping row, after
 * Save. A pattern with a problem leaves the one shown before.
 */
export function Preview({ patterns }: { patterns: FilePatterns }) {
  const { t } = useTranslation("file-patterns");
  const id = useId();
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(() =>
    lastValid(defaultPatterns, patterns),
  );
  const valid = lastValid(shown, patterns);
  if (valid !== shown) setShown(valid);
  return (
    <>
      <Button
        variant="ghost"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
        className="px-3"
      >
        {open ? t("hidePreview") : t("preview")}
        <ChevronDown
          aria-hidden
          size={16}
          className={cn(open && "rotate-180")}
        />
      </Button>
      {open && (
        <div
          id={id}
          className="grid w-full grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-3"
        >
          <Tree root="ebook" patterns={valid} />
          <Tree root="audiobook" patterns={valid} />
        </div>
      )}
    </>
  );
}

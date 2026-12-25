import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { Headphones } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useFormat } from "../../lib/format";
import { BatchPage, BatchRow, useBookLine } from "./batch-page";
import type { Option } from "./choices";
import {
  type AudiobookItem,
  audiobookBatchQuery,
  importAudiobooks,
} from "./queries";

const guideUrl =
  "https://github.com/mstegmeyer/hootshelf/wiki/Moving-from-Audible";

function useProblemText() {
  const { t } = useTranslation("imports");
  return (code: string) => {
    switch (code) {
      case "duplicate_file":
      case "not_found":
        return t(`problems.${code}`);
      case "unreadable_file":
      case "format_exists":
      case "mixed_folder":
      case "crowded_folder":
      case "changed":
        return t(`audiobooks.problems.${code}`);
      default:
        return t("problems.other");
    }
  };
}

export function AudiobookImportPage() {
  const { t } = useTranslation("imports");
  const queryClient = useQueryClient();
  const items = useInfiniteQuery(audiobookBatchQuery);
  const problemText = useProblemText();
  return (
    <BatchPage
      title={t("audiobooks.title")}
      subtitle={
        <>
          {t("audiobooks.subtitle")}{" "}
          <a href={guideUrl} target="_blank" rel="noreferrer">
            {t("audiobooks.guide")}
          </a>
        </>
      }
      empty={t("audiobooks.empty")}
      items={items}
      send={async (choice, { files, size }) =>
        (await importAudiobooks([{ ...choice, files, size }]))[0]
      }
      onCheckAgain={() =>
        void queryClient.resetQueries({
          queryKey: audiobookBatchQuery.queryKey,
        })
      }
      problemText={problemText}
      renderItem={(item, option, onChange) => (
        <ItemRow item={item} option={option} onChange={onChange} />
      )}
    />
  );
}

function ItemRow({
  item,
  option,
  onChange,
}: {
  item: AudiobookItem;
  option: Option;
  onChange: (option: Option) => void;
}) {
  const { t } = useTranslation("audiobooks");
  const format = useFormat();
  const bookLine = useBookLine();
  const problemText = useProblemText();
  const { book, problem } = item;
  const files = [
    item.duration > 0 ? format.length(item.duration) : null,
    t("file.tracks", { count: item.files }),
    format.fileSize(item.size),
  ]
    .filter((text) => text !== null)
    .join(" · ");
  const isFixed = problem !== null && problem.code !== "format_exists";

  return (
    <BatchRow
      item={item}
      icon={Headphones}
      title={book.subtitle ? `${book.title}: ${book.subtitle}` : book.title}
      lines={[bookLine(book), item.key, files].filter((line) => line !== "")}
      problem={
        problem && (
          <p className="text-[13px] text-danger leading-[18px]">
            {problemText(problem.code)}
          </p>
        )
      }
      isFixed={isFixed}
      option={option}
      onChange={onChange}
    />
  );
}

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { BookOpen } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { cn } from "../../lib/cn";
import { myReadingQuery } from "../reading/queries";
import { type Answer, useTrackingQuestion } from "../reading/tracking-question";
import { positionQuery } from "./queries";
import { ReadQuestion } from "./read-question";

/**
 * Opens the browser EPUB reader, asking first whether this counts as reading
 * the book (with the same "Just looking" memory as `ListenButton`).
 */
export function ReadButton({
  bookId,
  fileId,
  variant = "primary",
  label,
  showIcon = true,
  className,
}: {
  bookId: string;
  fileId: string;
  variant?: "primary" | "secondary";
  /** Explicit button label (e.g. "Continue" on the Reading page); defaults to "Continue" when a position exists, else "Read". */
  label?: string;
  showIcon?: boolean;
  className?: string;
}) {
  const { t } = useTranslation("reader");
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { data: position } = useQuery(positionQuery(fileId));
  const question = useTrackingQuestion(bookId);

  const openReader = (fromStart = false) =>
    navigate({
      to: "/read/$fileId",
      params: { fileId },
      search: fromStart ? { fromStart: true } : {},
    });

  const start = () =>
    question.run(async () => {
      const { current } = await queryClient.fetchQuery({
        ...myReadingQuery(bookId),
        staleTime: 0,
      });
      if (!question.ask(current)) await openReader();
    });

  const answer = (choice: Answer) =>
    question.run(async () => {
      const fromStart = await question.keepAnswer(choice);
      question.close();
      await openReader(fromStart);
    }, true);

  const text = label ?? (position ? t("continue") : t("read"));

  return (
    <>
      <Button
        variant={variant}
        disabled={question.pending}
        onClick={start}
        className={cn("gap-2", className)}
      >
        {showIcon && <BookOpen aria-hidden size={16} />}
        {text}
      </Button>
      <ReadQuestion question={question} onAnswer={answer} />
    </>
  );
}

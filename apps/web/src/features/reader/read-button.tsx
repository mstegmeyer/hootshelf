import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { BookOpen } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { cn } from "../../lib/cn";
import { positionQuery } from "./queries";

/** Opens the browser EPUB reader. */
export function ReadButton({
  fileId,
  variant = "primary",
  label,
  showIcon = true,
  className,
}: {
  fileId: string;
  variant?: "primary" | "secondary";
  /** Explicit button label (e.g. "Continue" on the Reading page); defaults to "Continue" when a position exists, else "Read". */
  label?: string;
  showIcon?: boolean;
  className?: string;
}) {
  const { t } = useTranslation("reader");
  const navigate = useNavigate();
  const { data: position } = useQuery(positionQuery(fileId));

  const text = label ?? (position ? t("continue") : t("read"));

  return (
    <Button
      variant={variant}
      onClick={() => void navigate({ to: "/read/$fileId", params: { fileId } })}
      className={cn("gap-2", className)}
    >
      {showIcon && <BookOpen aria-hidden size={16} />}
      {text}
    </Button>
  );
}

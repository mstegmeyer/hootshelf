import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { BookOpen } from "lucide-react";
import type { ComponentProps } from "react";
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
  size,
  className,
}: {
  fileId: string;
  variant?: ComponentProps<typeof Button>["variant"];
  /** Explicit button label (e.g. "Continue" on the Reading page); defaults to "Continue" when a position exists, else "Read". */
  label?: string;
  showIcon?: boolean;
  size?: ComponentProps<typeof Button>["size"];
  className?: string;
}) {
  const { t } = useTranslation("reader");
  const navigate = useNavigate();
  const { data: position } = useQuery(positionQuery(fileId));

  const text = label ?? (position ? t("continue") : t("read"));

  return (
    <Button
      variant={variant}
      size={size}
      onClick={() => void navigate({ to: "/read/$fileId", params: { fileId } })}
      className={cn("gap-2", className)}
    >
      {showIcon && <BookOpen aria-hidden size={16} />}
      {text}
    </Button>
  );
}

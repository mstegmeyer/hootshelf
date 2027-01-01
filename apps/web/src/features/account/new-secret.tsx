import { Copy } from "lucide-react";
import { type ReactNode, useRef } from "react";
import { Button } from "../../components/ui/button";
import { useToast } from "../../components/ui/toast";

export function NewSecret({
  title,
  secret,
  shown = secret,
  copyLabel,
  copiedMessage,
  copyFailedMessage,
  hint,
  onCopy,
}: {
  title: string;
  secret: string;
  /** The secret as laid out on screen. */
  shown?: ReactNode;
  copyLabel: string;
  copiedMessage: string;
  copyFailedMessage: string;
  hint: string;
  /** After the copying was tried. */
  onCopy?: () => void;
}) {
  const toast = useToast();
  const code = useRef<HTMLElement>(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(secret);
      toast({ message: copiedMessage });
    } catch {
      if (code.current) {
        window.getSelection()?.selectAllChildren(code.current);
      }
      toast({ message: copyFailedMessage });
    }
    onCopy?.();
  };

  return (
    <div
      role="status"
      className="flex flex-col gap-2 rounded-lg border border-border bg-raised p-3"
    >
      <p className="font-semibold text-sm">{title}</p>
      <div className="flex flex-wrap gap-2">
        <code
          ref={code}
          className="min-w-0 flex-[1_1_20rem] select-all break-all rounded-lg border border-border bg-surface px-3 py-1.5 font-mono text-[19px] text-ink leading-7"
        >
          {shown}
        </code>
        <Button variant="secondary" onClick={copy} className="shrink-0">
          <Copy aria-hidden size={16} />
          {copyLabel}
        </Button>
      </div>
      <p className="text-ink-muted text-sm">{hint}</p>
    </div>
  );
}

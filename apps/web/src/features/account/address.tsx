import { Copy } from "lucide-react";
import { useId, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { useToast } from "../../components/ui/toast";

/** An address of this server, or a command with one, to copy elsewhere. */
export function Address({
  label,
  name,
  value,
  copied,
  copyFailed,
  onCopy,
}: {
  /** "Address" without it. */
  label?: string;
  /** What the address is, for screen readers, where the label does not say. */
  name?: string;
  value: string;
  copied: string;
  /** What to say if copying fails, where it is not an address. */
  copyFailed?: string;
  /** After the copying was tried. */
  onCopy?: () => void;
}) {
  const { t } = useTranslation("account");
  const toast = useToast();
  const id = useId();
  const input = useRef<HTMLTextAreaElement>(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      toast({ message: copied });
    } catch {
      input.current?.select();
      toast({ message: copyFailed ?? t("phoneCopyFailed") });
    }
    onCopy?.();
  };

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="font-semibold text-[13px] leading-[18px]">
        {label ?? t("addressLabel")}
      </label>
      <div className="flex gap-2">
        <textarea
          ref={input}
          id={id}
          aria-label={name}
          rows={1}
          readOnly
          value={value}
          onFocus={(event) => event.currentTarget.select()}
          className="field-sizing-content min-h-10 min-w-0 flex-1 resize-none break-all rounded-lg border border-border bg-raised px-3 py-2 font-mono text-ink text-sm"
        />
        <Button variant="secondary" onClick={copy} className="shrink-0">
          <Copy aria-hidden size={16} />
          {t("phoneCopy")}
        </Button>
      </div>
    </div>
  );
}

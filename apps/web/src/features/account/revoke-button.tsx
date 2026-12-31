import { useMutation } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
} from "../../components/ui/dialog";
import { FormError } from "../../components/ui/field";
import { controlBeside } from "../../components/ui/held-row";
import { ignoreGone } from "../../lib/held";
import { useErrorMessage } from "../../lib/use-error-message";

/**
 * Asks before a key is revoked, and then does it without an undo: whoever
 * revokes one that got out has to be able to rely on it.
 */
export function RevokeButton({
  name,
  revoke,
  onRevoked,
}: {
  name: string;
  revoke: () => Promise<unknown>;
  onRevoked: () => void;
}) {
  const { t } = useTranslation(["account", "common"]);
  const errorMessage = useErrorMessage();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const isRevoked = useRef(false);
  const textId = useId();
  const send = useMutation({
    mutationFn: () => revoke().catch(ignoreGone),
    // Waiting for a connection would look as if the key were gone already.
    networkMode: "always",
    onSuccess: () => {
      isRevoked.current = true;
      setOpen(false);
      onRevoked();
    },
  });

  return (
    <>
      <Button
        ref={button}
        variant="secondary"
        onClick={() => {
          send.reset();
          setOpen(true);
        }}
      >
        <Trash2 aria-hidden size={14} />
        {t("appPasswordRevoke")}
      </Button>
      {/* Not closed before the answer, or nobody would hear of a failure. */}
      <Dialog
        open={open}
        onOpenChange={(next) => !send.isPending && setOpen(next)}
      >
        <DialogContent
          title={t("revokeTitle", { name })}
          describedBy={textId}
          initialFocus={cancel}
          closeFocus={() => {
            const row = button.current?.closest("li");
            return isRevoked.current && row
              ? controlBeside(row)
              : button.current;
          }}
        >
          <p id={textId} className="text-sm">
            {t("revokeText")}
          </p>
          <FormError>
            {send.error ? errorMessage(send.error) : undefined}
          </FormError>
          <DialogFooter>
            <Button
              variant="dangerSolid"
              pending={send.isPending}
              onClick={() => send.mutate()}
            >
              {t("appPasswordRevoke")}
            </Button>
            <DialogClose asChild>
              <Button ref={cancel} variant="secondary" blocked={send.isPending}>
                {t("common:form.cancel")}
              </Button>
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

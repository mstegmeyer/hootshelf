import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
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
import { Switch } from "../../components/ui/switch";
import { instanceQuery } from "../../lib/session";
import { useErrorMessage } from "../../lib/use-error-message";
import { Section } from "../account/section";
import { allowWishlistLinks, wishlistLinkQuery } from "../wishlist/queries";

/** Whether people without an account can open wishlists. */
export function WishlistLinks() {
  const { t } = useTranslation("users");
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  // Asked again on every visit: another admin may have changed it.
  const { data: instance } = useSuspenseQuery({
    ...instanceQuery,
    staleTime: 0,
  });
  const readOnly = Boolean(instance.demo);
  const enabled = instance.capabilities.wishlistLinks;
  const [confirming, setConfirming] = useState(false);
  const allow = useMutation({
    mutationFn: allowWishlistLinks,
    networkMode: "always",
    onSuccess: (_, wishlistLinks) => {
      queryClient.setQueryData(
        instanceQuery.queryKey,
        (instance) =>
          instance && {
            ...instance,
            capabilities: { ...instance.capabilities, wishlistLinks },
          },
      );
      // One loaded before would keep "Share wishlist" on an empty list.
      queryClient.removeQueries({ queryKey: wishlistLinkQuery.queryKey });
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: instanceQuery.queryKey });
    },
  });
  const id = useId();
  const toggle = useRef<HTMLButtonElement>(null);

  return (
    <Section
      title={t("wishlistLinks.title")}
      intro={readOnly ? t("wishlistLinks.demo") : undefined}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <label htmlFor={id} className="font-semibold text-sm">
            {t("wishlistLinks.label")}
          </label>
          <p id={`${id}-hint`} className="text-ink-muted text-sm">
            {t("wishlistLinks.hint")}
          </p>
        </div>
        <Switch
          ref={toggle}
          id={id}
          aria-describedby={`${id}-hint`}
          checked={allow.isPending ? allow.variables : enabled}
          disabled={readOnly}
          onCheckedChange={(checked) => {
            // Ignored while saving: disabling would drop the keyboard focus.
            if (allow.isPending) return;
            if (checked) allow.mutate(true);
            else setConfirming(true);
          }}
        />
      </div>
      <FormError>
        {allow.error ? errorMessage(allow.error) : undefined}
      </FormError>
      {confirming && (
        <ConfirmSwitchOff
          closeFocus={() => toggle.current}
          onClose={() => setConfirming(false)}
          onConfirm={() => allow.mutate(false)}
        />
      )}
    </Section>
  );
}

function ConfirmSwitchOff({
  closeFocus,
  onClose,
  onConfirm,
}: {
  closeFocus: () => HTMLElement | null;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation(["users", "common"]);
  const cancel = useRef<HTMLButtonElement>(null);
  const textId = useId();
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title={t("wishlistLinks.offTitle")}
        describedBy={textId}
        initialFocus={cancel}
        closeFocus={closeFocus}
      >
        <p id={textId} className="text-sm">
          {t("wishlistLinks.offText")}
        </p>
        <DialogFooter>
          <Button
            variant="dangerSolid"
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {t("wishlistLinks.offAction")}
          </Button>
          <DialogClose asChild>
            <Button ref={cancel} variant="secondary">
              {t("common:form.cancel")}
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

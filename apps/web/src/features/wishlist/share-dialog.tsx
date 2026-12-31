import { isHomeOnlyAddress, wishlistText } from "@hootshelf/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
} from "../../components/ui/dialog";
import { useToast } from "../../components/ui/toast";
import { cn } from "../../lib/cn";
import { instanceQuery, sessionQuery } from "../../lib/session";
import { useErrorMessage } from "../../lib/use-error-message";
import {
  createWishlistLink,
  removeWishlistLink,
  wishlistBooksQuery,
  wishlistLinkQuery,
} from "./queries";

const body = "text-ink-nav text-sm leading-5";
const muted = "text-ink-muted text-sm leading-5";
const fieldClass =
  "w-full rounded-lg border border-control bg-surface px-3 text-sm";
const textButton =
  "min-h-11 cursor-pointer font-semibold text-sm aria-disabled:cursor-default aria-disabled:opacity-60";

export function ShareWishlistDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation("wishlist");
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent title={t("share")} layout="sheet">
        <ShareWishlist />
      </DialogContent>
    </Dialog>
  );
}

function ShareWishlist() {
  const { t } = useTranslation("wishlist");
  const { t: tCommon } = useTranslation("common");
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  // Asked again on every opening: an admin may have turned links off or on.
  const { data: instance } = useQuery({ ...instanceQuery, staleTime: 0 });
  const { data: session } = useQuery(sessionQuery);
  const linksOn = instance?.capabilities.wishlistLinks;
  const link = useQuery({ ...wishlistLinkQuery, enabled: linksOn === true });
  // Loaded up front: a browser only writes to the clipboard right on a click.
  const books = useQuery(wishlistBooksQuery);
  const [failedCopy, setFailedCopy] = useState<"link" | "text">();
  const [confirming, setConfirming] = useState<"newLink" | "switchOff">();
  const linkField = useRef<HTMLInputElement>(null);
  const linkId = useId();

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: wishlistLinkQuery.queryKey });
  const create = useMutation({
    mutationFn: createWishlistLink,
    networkMode: "always",
    onSuccess: ({ token }) =>
      queryClient.setQueryData(wishlistLinkQuery.queryKey, { token }),
    onError: () =>
      queryClient.invalidateQueries({ queryKey: instanceQuery.queryKey }),
    onSettled: refresh,
  });
  const switchOff = useMutation({
    mutationFn: removeWishlistLink,
    networkMode: "always",
    onSuccess: () => {
      queryClient.setQueryData(wishlistLinkQuery.queryKey, { token: null });
      toast({ message: t("dialog.switchedOff") });
    },
    onError: (error) => toast({ message: errorMessage(error) }),
    onSettled: refresh,
  });

  const token = link.data?.token;
  const url = token ? `${window.location.origin}/wish/${token}` : null;
  const homeOnly = isHomeOnlyAddress(window.location.origin);
  const text =
    books.data &&
    session &&
    wishlistText(t("heading", { name: session.user.name }), books.data);

  async function copy(what: "link" | "text", value: string) {
    setFailedCopy(undefined);
    try {
      // Missing altogether on a page served over plain http.
      await navigator.clipboard.writeText(value);
      toast({
        message:
          what === "link" ? t("dialog.linkCopied") : t("dialog.textCopied"),
      });
    } catch {
      setFailedCopy(what);
      if (what === "link") linkField.current?.select();
    }
  }

  const surprise = <p className={muted}>{t("dialog.surprise")}</p>;
  const copyText = (primary: boolean) => (
    <Button
      key="text"
      variant={primary ? "primary" : "secondary"}
      disabled={!text || books.data?.length === 0}
      onClick={() => text && void copy("text", text)}
    >
      {t("dialog.copyText")}
    </Button>
  );
  /** The button for the link and the list as text, the recommended one first. */
  const buttons = (label: string, onClick: () => void, pending: boolean) => {
    const linkButton = (
      <Button
        key="link"
        variant={homeOnly ? "secondary" : "primary"}
        pending={pending}
        onClick={onClick}
      >
        {label}
      </Button>
    );
    return (
      <>
        <DialogFooter>
          {homeOnly
            ? [copyText(true), linkButton]
            : [linkButton, copyText(false)]}
        </DialogFooter>
        {surprise}
      </>
    );
  };
  const reach = homeOnly && (
    <p className="rounded-lg bg-lent-tint px-3 py-2 text-lent text-sm leading-5">
      {t("dialog.homeOnly")}
    </p>
  );
  const failure = (message: string) => (
    <p role="alert" className="text-danger text-sm leading-5">
      {message}
    </p>
  );
  const textFallback = failedCopy === "text" && text && (
    <>
      {failure(t("dialog.textNotCopied"))}
      <textarea
        readOnly
        aria-label={t("dialog.copyText")}
        value={text}
        rows={5}
        ref={(element) => element?.select()}
        onFocus={(event) => event.currentTarget.select()}
        className={cn(fieldClass, "shrink-0 py-2")}
      />
    </>
  );

  if (!instance) return null;
  if (!linksOn) {
    return (
      <>
        <p className={body}>{t("dialog.linksOff")}</p>
        {textFallback}
        <DialogFooter>{copyText(true)}</DialogFooter>
      </>
    );
  }

  return (
    <>
      <p className={body}>{t("dialog.lead")}</p>
      {link.isError && !link.data ? (
        <div className="flex flex-col items-start gap-2">
          <p role="alert" className={muted}>
            {t("dialog.notLoaded")}
          </p>
          <Button variant="secondary" onClick={() => void link.refetch()}>
            {tCommon("errors.retry")}
          </Button>
          {surprise}
        </div>
      ) : url ? (
        <>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={linkId} className="font-semibold text-[13px]">
              {t("dialog.linkLabel")}
            </label>
            <input
              id={linkId}
              ref={linkField}
              readOnly
              value={url}
              onFocus={(event) => event.currentTarget.select()}
              className={cn(fieldClass, "h-11 truncate")}
            />
            {failedCopy === "link" && failure(t("dialog.linkNotCopied"))}
          </div>
          {reach}
          {textFallback}
          {buttons(t("dialog.copyLink"), () => void copy("link", url), false)}
          <div className="flex flex-wrap justify-between gap-x-4 border-border border-t pt-2">
            <button
              type="button"
              onClick={() => {
                if (!create.isPending) setConfirming("newLink");
              }}
              aria-disabled={create.isPending}
              className={cn(textButton, "text-accent")}
            >
              {t("newLink.action")}
            </button>
            <button
              type="button"
              onClick={() => {
                if (!switchOff.isPending) setConfirming("switchOff");
              }}
              aria-disabled={switchOff.isPending}
              className={cn(textButton, "text-danger")}
            >
              {t("switchOff.action")}
            </button>
          </div>
          {create.isError && failure(t("dialog.createFailed"))}
        </>
      ) : (
        link.data && (
          <>
            {reach}
            {textFallback}
            {create.isError && failure(t("dialog.createFailed"))}
            {buttons(
              t("dialog.create"),
              () => create.mutate(),
              create.isPending,
            )}
          </>
        )
      )}
      {confirming && (
        <ConfirmDialog
          kind={confirming}
          onClose={() => setConfirming(undefined)}
          onConfirm={() => {
            if (confirming === "newLink") create.mutate();
            else switchOff.mutate();
          }}
        />
      )}
    </>
  );
}

function ConfirmDialog({
  kind,
  onClose,
  onConfirm,
}: {
  kind: "newLink" | "switchOff";
  onClose: () => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation("wishlist");
  const { t: tCommon } = useTranslation("common");
  const cancel = useRef<HTMLButtonElement>(null);
  const warning = useId();
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title={t(`${kind}.title`)}
        describedBy={warning}
        initialFocus={cancel}
      >
        <p id={warning} className={body}>
          {t(`${kind}.text`)}
        </p>
        <DialogFooter>
          <Button
            variant="dangerSolid"
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {t(`${kind}.action`)}
          </Button>
          <DialogClose asChild>
            <Button ref={cancel} variant="secondary">
              {tCommon("form.cancel")}
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

import { isHomeOnlyAddress, wishlistText } from "@hootshelf/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Ellipsis, List, Share as ShareIcon } from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useTranslation } from "react-i18next";
import { ActionButton, ActionReason } from "../../components/ui/action-button";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
} from "../../components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../components/ui/dropdown-menu";
import { HeldRow } from "../../components/ui/held-row";
import { Switch } from "../../components/ui/switch";
import { useAction } from "../../components/ui/use-action";
import { cn } from "../../lib/cn";
import { type HeldKey, useHeld, useHeldDeletions } from "../../lib/held";
import { invalidateHeld } from "../../lib/query-keys";
import { instanceQuery, sessionQuery } from "../../lib/session";
import { heldBook } from "../books/removal";
import { useIsCleared } from "../reading/clear-status";
import {
  createWishlistLink,
  openWishlistLink,
  removeWishlistLink,
  wishlistBooksQuery,
  wishlistLinkQuery,
} from "./queries";

const body = "text-ink-nav text-sm leading-5";
const muted = "text-ink-muted text-sm leading-5";
const fieldClass =
  "w-full rounded-lg border border-control bg-surface px-3 text-sm";

export const ownLink: HeldKey = "wishlistLink:own";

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

/** The wishes that are not being removed, in the order others see them. */
export function useOwnWishes() {
  const { data, isError, fetchStatus, refetch } = useQuery(wishlistBooksQuery);
  const { has } = useHeld();
  const isCleared = useIsCleared();
  return {
    wishes: data?.filter(
      ({ id, book }) =>
        !has(heldBook(book.id)) && !isCleared({ id, status: "want" }),
    ),
    failed: !data && (isError || fetchStatus === "paused"),
    retry: () => void refetch(),
  };
}

export function NotLoaded({
  message,
  onRetry,
}: {
  message: string;
  onRetry(): void;
}) {
  const { t } = useTranslation("common");
  return (
    <div className="flex flex-col items-start gap-2">
      <p role="alert" className={muted}>
        {message}
      </p>
      <Button variant="secondary" size="small" onClick={onRetry}>
        {t("errors.retry")}
      </Button>
    </div>
  );
}

/** The link to one's wishlist and the list as text. */
export function ShareWishlist() {
  const { t } = useTranslation("wishlist");
  const { has, hold, undo } = useHeld();
  const { subscribe, sending } = useHeldDeletions();
  // Sent, it can no longer be taken back.
  const isSending = useSyncExternalStore(subscribe, () =>
    sending().has(ownLink),
  );
  const isGoing = has(ownLink);
  const queryClient = useQueryClient();
  // Asked again on every opening: an admin may have turned links off or on.
  const about = useQuery({ ...instanceQuery, staleTime: 0 });
  const instance = about.data;
  const { data: session } = useQuery(sessionQuery);
  const linksOn = instance?.capabilities.wishlistLinks;
  const link = useQuery({ ...wishlistLinkQuery, enabled: linksOn === true });
  // Loaded up front: a browser only writes to the clipboard right on a click.
  const { wishes, ...own } = useOwnWishes();
  const [failed, setFailed] = useState<"link" | "text">();
  const [confirming, setConfirming] = useState(false);
  const [isNew, setIsNew] = useState(false);
  const linkField = useRef<HTMLInputElement>(null);
  const linkSwitch = useRef<HTMLButtonElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const linkId = useId();
  const switchId = useId();

  const create = useMutation({
    mutationFn: openWishlistLink,
    networkMode: "always",
    onSuccess: ({ token }) =>
      queryClient.setQueryData(wishlistLinkQuery.queryKey, { token }),
    onError: () =>
      queryClient.invalidateQueries({ queryKey: instanceQuery.queryKey }),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: wishlistLinkQuery.queryKey }),
  });
  const switchOff = () => {
    setIsNew(false);
    hold({
      keys: [ownLink],
      refusal: (reason) => t("dialog.notSwitchedOff", { reason }),
      send: removeWishlistLink,
      refresh: () =>
        invalidateHeld(queryClient, "wishlistLink", wishlistLinkQuery.queryKey),
    });
  };

  const token = link.data?.token;
  const url = token ? `${window.location.origin}/wish/${token}` : null;
  const isOpen = url !== null && !isGoing;
  const homeOnly = isHomeOnlyAddress(window.location.origin);
  const text =
    wishes?.length && session
      ? wishlistText(
          t("heading", { name: session.user.name }),
          wishes.map(({ book }) => book),
        )
      : null;

  async function write(what: "link" | "text", value: string) {
    setFailed(undefined);
    try {
      // Missing altogether on a page served over plain http.
      await navigator.clipboard.writeText(value);
    } catch (error) {
      setFailed(what);
      if (what === "link") linkField.current?.select();
      throw error;
    }
  }
  const copied = t("preview.copied");
  const copyLink = useAction({
    run: () => write("link", url ?? ""),
    errorMessage: () => t("dialog.linkNotCopied"),
  });
  const copyText = useAction({
    run: () => write("text", text ?? ""),
    errorMessage: () => t("dialog.textNotCopied"),
  });

  const textButton = own.failed ? (
    <NotLoaded key="text" message={t("page.failedTitle")} onRetry={own.retry} />
  ) : (
    text && (
      <ActionButton
        key="text"
        action={copyText}
        icon={<List aria-hidden size={16} />}
        words={{ idle: t("dialog.copyText"), done: copied }}
        variant="secondary"
        size="small"
      />
    )
  );
  const textFallback = failed === "text" && text && (
    <textarea
      readOnly
      aria-label={t("dialog.copyText")}
      value={text}
      rows={5}
      ref={(element) => element?.select()}
      onFocus={(event) => event.currentTarget.select()}
      className={cn(fieldClass, "shrink-0 py-2")}
    />
  );

  const asText = (
    <>
      <div className="flex flex-wrap gap-2">{textButton}</div>
      <ActionReason action={copyText} />
      {textFallback}
    </>
  );
  if (instance && !linksOn) {
    return (
      <>
        <p className={body}>{t("dialog.linksOff")}</p>
        {asText}
      </>
    );
  }
  if (!instance || !link.data) {
    const asked = instance ? link : about;
    return (
      <>
        {asked.fetchStatus === "paused" ? (
          <p role="status" className={muted}>
            {t("dialog.offline")}
          </p>
        ) : asked.isError ? (
          <NotLoaded
            message={t("dialog.notLoaded")}
            onRetry={() => void asked.refetch()}
          />
        ) : (
          <p role="status" className={muted}>
            {t("preview.loading")}
          </p>
        )}
        {asText}
      </>
    );
  }

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={switchId} className="flex min-w-0 flex-col">
          <span className="font-semibold">{t("preview.open")}</span>
          <span className={muted}>{t("preview.openHint")}</span>
        </label>
        <Switch
          id={switchId}
          ref={linkSwitch}
          checked={isOpen || create.isPending}
          pending={create.isPending || isSending}
          // Safari does not focus a button that is clicked.
          onClick={(event) => event.currentTarget.focus()}
          onCheckedChange={(on) => {
            if (!on) switchOff();
            else if (isGoing) undo(ownLink);
            else create.mutate();
          }}
        />
      </div>
      {create.isError && (
        <p role="alert" className="text-danger text-sm leading-5">
          {t("dialog.createFailed")}
        </p>
      )}
      {url && (
        <HeldRow
          as="div"
          held={ownLink}
          label={`${t("dialog.goingOff")}. ${t("preview.newAddress")}`}
          focusAfter={() => linkField.current ?? linkSwitch.current}
          className="flex flex-col gap-1.5"
        >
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
        </HeldRow>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {isOpen && (
          <ActionButton
            key="link"
            action={copyLink}
            icon={<Copy aria-hidden size={16} />}
            words={{ idle: t("preview.copy"), done: copied }}
            size="small"
          />
        )}
        {isOpen && "share" in navigator && (
          <Button
            key="send"
            variant="secondary"
            size="small"
            onClick={() =>
              // Closing the share sheet again is no failure.
              void navigator
                .share({ text: t("dialog.message", { url }) })
                .catch(() => {})
            }
          >
            <ShareIcon aria-hidden size={16} />
            {t("preview.send")}
          </Button>
        )}
        {textButton}
        {isOpen && (
          <DropdownMenu key="more">
            <DropdownMenuTrigger
              ref={more}
              aria-label={t("preview.menu")}
              className="flex size-11 cursor-pointer items-center justify-center rounded-full text-ink hover:bg-chip"
            >
              <Ellipsis aria-hidden size={20} />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => setConfirming(true)}>
                {t("newLink.action")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {isOpen && <ActionReason action={copyLink} />}
      <ActionReason action={copyText} />
      {textFallback}
      {homeOnly && (
        <p className="rounded-lg bg-lent-tint px-3 py-2 text-lent text-sm leading-5">
          {t("dialog.homeOnly")}
        </p>
      )}
      <p role="status" className="font-semibold text-sm empty:hidden">
        {isNew && t("preview.isNew")}
      </p>
      <p className={muted}>{t("preview.surprise")}</p>
      {confirming && (
        <NewLinkDialog
          onClose={() => setConfirming(false)}
          onMade={() => setIsNew(true)}
          closeFocus={() => more.current}
        />
      )}
    </>
  );
}

function NewLinkDialog({
  onClose,
  onMade,
  closeFocus,
}: {
  onClose: () => void;
  onMade: () => void;
  closeFocus: () => HTMLElement | null;
}) {
  const { t } = useTranslation("wishlist");
  const { t: tCommon } = useTranslation("common");
  const queryClient = useQueryClient();
  const cancel = useRef<HTMLButtonElement>(null);
  const warning = useId();
  const action = useAction({
    run: async () => {
      const made = await createWishlistLink();
      queryClient.setQueryData(wishlistLinkQuery.queryKey, made);
      onMade();
    },
    errorMessage: () => t("dialog.createFailed"),
  });
  // Once asked for, the old link is as good as gone: the answer is waited for.
  const isAsking = action.phase === "pressed" || action.phase === "working";
  const close = useRef(onClose);
  close.current = onClose;
  const isMade = action.phase === "done";
  // Long enough to be seen.
  useEffect(() => {
    if (!isMade) return;
    const timer = setTimeout(() => close.current(), 600);
    return () => clearTimeout(timer);
  }, [isMade]);
  return (
    <Dialog open onOpenChange={(open) => !open && !isAsking && onClose()}>
      <DialogContent
        title={t("newLink.title")}
        describedBy={warning}
        initialFocus={cancel}
        closeFocus={closeFocus}
      >
        <p id={warning} className={body}>
          {t("newLink.text")}
        </p>
        <ActionReason action={action} />
        <DialogFooter>
          <ActionButton
            action={action}
            words={{ idle: t("newLink.action"), done: t("preview.made") }}
            variant="danger"
          />
          <DialogClose asChild>
            <Button
              ref={cancel}
              variant="secondary"
              aria-disabled={isAsking || undefined}
            >
              {tCommon("form.cancel")}
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

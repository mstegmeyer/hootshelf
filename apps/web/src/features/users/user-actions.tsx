import { useMutation, useQueryClient } from "@tanstack/react-query";
import { MoreHorizontal } from "lucide-react";
import { type ReactNode, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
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
import { FormError } from "../../components/ui/field";
import { controlBeside } from "../../components/ui/held-row";
import { ApiError, api, unwrap } from "../../lib/api";
import { queryKeys } from "../../lib/query-keys";
import { useErrorMessage } from "../../lib/use-error-message";
import { MemberAvatar } from "../reading/member-avatar";

type User = { id: string; name: string; role: "admin" | "member" };

function ConfirmDialog({
  open,
  onOpenChange,
  title,
  text,
  confirmLabel,
  cancelLabel,
  danger = false,
  action,
  focusAfter,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  text: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  action: () => Promise<unknown>;
  /** What takes the focus once this is done and gone with its row. */
  focusAfter?: () => HTMLElement | undefined;
}) {
  const { t } = useTranslation(["users", "common"]);
  const cancel = useRef<HTMLButtonElement>(null);
  const textId = useId();
  const queryClient = useQueryClient();
  const errorMessage = useErrorMessage();
  const confirm = useMutation({
    mutationFn: action,
    onSuccess: async () => {
      // Found while the row is still there.
      const next = focusAfter?.();
      await queryClient.invalidateQueries({ queryKey: queryKeys.users.all });
      onOpenChange(false);
      // After the window has given the focus back to what is gone.
      if (next) setTimeout(() => next.focus());
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        confirm.reset();
      }}
    >
      <DialogContent
        title={title}
        describedBy={textId}
        initialFocus={danger ? cancel : undefined}
      >
        <div id={textId} className="flex flex-col gap-2 text-sm">
          {text}
        </div>
        <FormError>
          {confirm.error &&
            (confirm.error instanceof ApiError &&
            confirm.error.code === "last_admin"
              ? t("lastAdmin")
              : errorMessage(confirm.error))}
        </FormError>
        <DialogFooter>
          <Button
            variant={danger ? "danger" : "primary"}
            pending={confirm.isPending}
            onClick={() => confirm.mutate()}
          >
            {confirmLabel}
          </Button>
          <DialogClose asChild>
            <Button ref={cancel} variant="secondary">
              {cancelLabel ?? t("common:form.cancel")}
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * A user's rarer actions behind "…": changing the role, and removal in the
 * danger colour, so it never looks like resetting a password.
 */
export function UserMenu({ user }: { user: User }) {
  const { t } = useTranslation("users");
  const [dialog, setDialog] = useState<"role" | "remove">();
  const trigger = useRef<HTMLButtonElement>(null);
  const onOpenChange = (open: boolean) => {
    if (!open) setDialog(undefined);
  };
  const role = user.role === "admin" ? "member" : "admin";
  const roleKey = role === "admin" ? "makeAdmin" : "removeAdmin";

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          ref={trigger}
          aria-label={t("menu", { name: user.name })}
          className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-ink-muted hover:bg-raised hover:text-ink md:size-10"
        >
          <MoreHorizontal aria-hidden size={18} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setDialog("role")}>
            {t(roleKey)}
          </DropdownMenuItem>
          <DropdownMenuItem
            className="text-danger data-[highlighted]:text-danger"
            onSelect={() => setDialog("remove")}
          >
            {t("remove")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={dialog === "role"}
        onOpenChange={onOpenChange}
        title={t(`${roleKey}Title`, { name: user.name })}
        text={t(`${roleKey}Text`, { name: user.name })}
        confirmLabel={t(roleKey)}
        action={() =>
          unwrap(
            api.users[":id"].role.$put({
              param: { id: user.id },
              json: { role },
            }),
          )
        }
      />
      <ConfirmDialog
        open={dialog === "remove"}
        onOpenChange={onOpenChange}
        title={t("removeTitle", { name: user.name })}
        text={
          <>
            <span className="self-start">
              <MemberAvatar name={user.name} own={false} />
            </span>
            <p>{t("removeAccount", { name: user.name })}</p>
            <p>{t("removeStays")}</p>
          </>
        }
        confirmLabel={t("remove")}
        cancelLabel={t("removeKeep", { name: user.name })}
        focusAfter={() => {
          const row = trigger.current?.closest("li");
          return row ? controlBeside(row) : undefined;
        }}
        danger
        action={() =>
          unwrap(api.users[":id"].$delete({ param: { id: user.id } }))
        }
      />
    </>
  );
}

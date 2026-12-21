import { useMutation, useQueryClient } from "@tanstack/react-query";
import { MoreHorizontal } from "lucide-react";
import { useId, useRef, useState } from "react";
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
import { ApiError, api, unwrap } from "../../lib/api";
import { queryKeys } from "../../lib/query-keys";
import { useErrorMessage } from "../../lib/use-error-message";

type User = { id: string; name: string; role: "admin" | "member" };

function ConfirmDialog({
  open,
  onOpenChange,
  title,
  text,
  confirmLabel,
  danger = false,
  action,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  text: string;
  confirmLabel: string;
  danger?: boolean;
  action: () => Promise<unknown>;
}) {
  const { t } = useTranslation(["users", "common"]);
  const cancel = useRef<HTMLButtonElement>(null);
  const textId = useId();
  const queryClient = useQueryClient();
  const errorMessage = useErrorMessage();
  const confirm = useMutation({
    mutationFn: action,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.users.all });
      onOpenChange(false);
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
        <p id={textId} className="text-sm">
          {text}
        </p>
        <FormError>
          {confirm.error &&
            (confirm.error instanceof ApiError &&
            confirm.error.code === "last_admin"
              ? t("lastAdmin")
              : errorMessage(confirm.error))}
        </FormError>
        <DialogFooter>
          <Button
            variant={danger ? "dangerSolid" : "primary"}
            disabled={confirm.isPending}
            onClick={() => confirm.mutate()}
          >
            {confirmLabel}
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

/**
 * A user's rarer actions behind "…": changing the role, and removal in the
 * danger colour, so it never looks like resetting a password.
 */
export function UserMenu({ user }: { user: User }) {
  const { t } = useTranslation("users");
  const [dialog, setDialog] = useState<"role" | "remove">();
  const onOpenChange = (open: boolean) => {
    if (!open) setDialog(undefined);
  };
  const role = user.role === "admin" ? "member" : "admin";
  const roleKey = role === "admin" ? "makeAdmin" : "removeAdmin";

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={t("menu", { name: user.name })}
          className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-ink-muted hover:bg-sidebar hover:text-ink md:size-10"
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
        text={t("removeText", { name: user.name })}
        confirmLabel={t("removeSubmit")}
        danger
        action={() =>
          unwrap(api.users[":id"].$delete({ param: { id: user.id } }))
        }
      />
    </>
  );
}

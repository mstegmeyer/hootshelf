import { useMutation } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTrigger,
} from "../../components/ui/dialog";
import { FormError } from "../../components/ui/field";
import { api, unwrap } from "../../lib/api";
import { useErrorMessage } from "../../lib/use-error-message";
import { PasswordField, SignInDetails } from "./sign-in-details";

export function ResetPasswordDialog({
  user,
}: {
  user: { id: string; name: string; email: string };
}) {
  const { t } = useTranslation(["users", "common"]);
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const errorMessage = useErrorMessage();

  const reset = useMutation({
    mutationFn: (password: string) =>
      unwrap(
        api.users[":id"].password.$put({
          param: { id: user.id },
          json: { password },
        }),
      ),
  });

  const changeOpen = (next: boolean) => {
    setOpen(next);
    // The password is shown once, after saving, and then forgotten.
    setPassword("");
    reset.reset();
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    reset.mutate(password);
  };

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary">{t("resetPassword")}</Button>
      </DialogTrigger>
      <DialogContent
        title={
          reset.isSuccess
            ? t("detailsTitle", { name: user.name })
            : t("resetTitle", { name: user.name })
        }
        closeLabel={t("common:form.cancel")}
      >
        {reset.isSuccess ? (
          <>
            <p role="status" className="text-sm">
              {t("resetDone", { name: user.name })}
            </p>
            <SignInDetails
              email={user.email}
              password={reset.variables}
              onDone={() => changeOpen(false)}
            />
          </>
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-4">
            <p className="text-sm">{t("resetSignsOut", { name: user.name })}</p>
            <PasswordField
              label={t("newPassword")}
              name="password"
              value={password}
              onValueChange={setPassword}
              autoFocus
            />
            <FormError>
              {reset.error ? errorMessage(reset.error) : undefined}
            </FormError>
            <Button
              type="submit"
              disabled={reset.isPending}
              className="self-start"
            >
              {t("common:form.save")}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

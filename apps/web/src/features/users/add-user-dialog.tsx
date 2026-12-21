import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogTrigger,
} from "../../components/ui/dialog";
import { Field, FormError } from "../../components/ui/field";
import { ApiError, api, unwrap } from "../../lib/api";
import { queryKeys } from "../../lib/query-keys";
import { useErrorMessage } from "../../lib/use-error-message";
import { PasswordField, SignInDetails } from "./sign-in-details";

type NewUser = { name: string; email: string; password: string };

export function AddUserDialog() {
  const { t } = useTranslation(["users", "common"]);
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const queryClient = useQueryClient();
  const errorMessage = useErrorMessage();

  const create = useMutation({
    mutationFn: (json: NewUser) => unwrap(api.users.$post({ json })),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.users.all }),
  });

  const changeOpen = (next: boolean) => {
    setOpen(next);
    // The password is shown once, after adding, and then forgotten.
    setPassword("");
    create.reset();
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    create.mutate({
      name: String(data.get("name")),
      email: String(data.get("email")),
      password,
    });
  };

  const added = create.isSuccess ? create.variables : undefined;
  const error = create.error;
  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button>{t("add")}</Button>
      </DialogTrigger>
      <DialogContent
        title={added ? t("detailsTitle", { name: added.name }) : t("addTitle")}
        closeLabel={t("common:form.cancel")}
      >
        {added ? (
          <SignInDetails
            email={added.email}
            password={added.password}
            onDone={() => changeOpen(false)}
          />
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-4">
            <Field
              label={t("common:form.name")}
              name="name"
              autoComplete="off"
              autoFocus
              required
            />
            <Field
              label={t("common:form.email")}
              name="email"
              type="email"
              autoComplete="off"
              required
            />
            <PasswordField
              label={t("common:form.password")}
              name="password"
              value={password}
              onValueChange={setPassword}
            />
            <FormError>
              {error &&
                (error instanceof ApiError && error.code === "email_taken"
                  ? t("emailTaken")
                  : error instanceof ApiError &&
                      error.code === "validation_failed" &&
                      error.message.startsWith("password:")
                    ? t("common:form.passwordHint")
                    : errorMessage(error))}
            </FormError>
            <DialogFooter>
              <Button type="submit" disabled={create.isPending}>
                {t("addSubmit")}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

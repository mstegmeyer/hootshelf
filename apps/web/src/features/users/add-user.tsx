import { generatePassword } from "@hootshelf/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronUp, UserPlus } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { Field, FormError } from "../../components/ui/field";
import { ApiError, api, unwrap } from "../../lib/api";
import { queryKeys } from "../../lib/query-keys";
import { useErrorMessage } from "../../lib/use-error-message";
import { PasswordField, SignInDetails } from "./sign-in-details";

type NewUser = { name: string; email: string; password: string };

/** "Add someone" unfolds here, and then says what to send them. */
export function AddUser() {
  const [open, setOpen] = useState(false);
  const wasOpen = useRef(false);
  const button = useRef<HTMLButtonElement>(null);
  const { t } = useTranslation("users");

  useEffect(() => {
    if (!open && wasOpen.current) button.current?.focus();
    wasOpen.current = open;
  }, [open]);

  return open ? (
    <NewPerson onClose={() => setOpen(false)} />
  ) : (
    <Button
      ref={button}
      variant="secondary"
      onClick={() => setOpen(true)}
      className="self-start"
    >
      <UserPlus aria-hidden size={16} />
      {t("addSomeone")}
    </Button>
  );
}

function NewPerson({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation(["users", "common"]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  /** Null while one is made up for them. */
  const [password, setPassword] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const errorMessage = useErrorMessage();

  const create = useMutation({
    mutationFn: (json: NewUser) => unwrap(api.users.$post({ json })),
    // The password must not outlive this card in the cache.
    gcTime: 0,
    // Sent later, nobody would be there to see the password.
    networkMode: "always",
    // Also after a lost answer: they may have been added all the same.
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.users.all });
    },
  });
  const added = create.isSuccess ? create.variables : undefined;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    create.mutate({
      name: name.trim(),
      email,
      password:
        password ?? generatePassword((bytes) => crypto.getRandomValues(bytes)),
    });
  };

  if (added) {
    return (
      <SignInDetails
        name={added.name}
        email={added.email}
        password={added.password}
        focusIntro
        onDone={onClose}
      />
    );
  }

  const { error } = create;
  const Chevron = password === null ? ChevronDown : ChevronUp;
  return (
    <form
      onSubmit={submit}
      className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-4"
    >
      <Field
        label={t("common:form.name")}
        value={name}
        onChange={(event) => setName(event.target.value)}
        readOnly={create.isPending}
        autoComplete="off"
        autoFocus
        pattern=".*\S.*"
        required
      />
      <Field
        label={t("common:form.email")}
        type="email"
        value={email}
        onChange={(event) => {
          setEmail(event.target.value);
          if (create.isError) create.reset();
        }}
        readOnly={create.isPending}
        autoComplete="off"
        required
      />
      <Button
        variant="ghost"
        size="small"
        aria-expanded={password !== null}
        onClick={() => setPassword(password === null ? "" : null)}
        className="self-start"
      >
        {t("choosePassword")}
        <Chevron aria-hidden size={16} />
      </Button>
      {password !== null && (
        <PasswordField
          label={t("common:form.password")}
          name="password"
          value={password}
          onValueChange={setPassword}
          readOnly={create.isPending}
        />
      )}
      <FormError>
        {error &&
          (error instanceof ApiError && error.code === "email_taken"
            ? t("emailInUse")
            : errorMessage(error))}
      </FormError>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" pending={create.isPending}>
          {name.trim() ? t("addNamed", { name: name.trim() }) : t("addSubmit")}
        </Button>
        <Button
          variant="secondary"
          onClick={onClose}
          blocked={create.isPending}
        >
          {t("common:form.cancel")}
        </Button>
      </div>
    </form>
  );
}

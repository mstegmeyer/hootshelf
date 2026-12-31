import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { useId } from "react";
import { useTranslation } from "react-i18next";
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
          id={id}
          aria-describedby={`${id}-hint`}
          checked={allow.isPending ? allow.variables : enabled}
          pending={allow.isPending}
          disabled={readOnly}
          onCheckedChange={(checked) => allow.mutate(checked)}
        />
      </div>
      <FormError>
        {allow.error ? errorMessage(allow.error) : undefined}
      </FormError>
    </Section>
  );
}

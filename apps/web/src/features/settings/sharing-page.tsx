import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { PageHeader } from "../../components/shell/page-header";
import { FormError } from "../../components/ui/field";
import { Switch } from "../../components/ui/switch";
import { useDocumentTitle } from "../../lib/document-title";
import { instanceQuery } from "../../lib/session";
import { useErrorMessage } from "../../lib/use-error-message";
import { Section } from "../account/section";
import { allowWishlistLinks, wishlistLinkQuery } from "../wishlist/queries";

export function SharingPage() {
  const { t } = useTranslation("settings");
  const title = t("pages.sharing.title");
  useDocumentTitle(title);
  // Asked again on every visit: another admin may have changed it.
  const { data: instance } = useSuspenseQuery({
    ...instanceQuery,
    staleTime: 0,
  });
  const readOnly = Boolean(instance.demo);

  return (
    <>
      <PageHeader title={title} subtitle={t("sharing.subtitle")} />
      {readOnly && (
        <p
          role="status"
          className="mb-4 max-w-2xl rounded-xl border border-border bg-sidebar px-4 py-3 text-ink-muted text-sm"
        >
          {t("sharing.demoNotice")}
        </p>
      )}
      <div className="max-w-2xl">
        <WishlistLinks
          enabled={instance.capabilities.wishlistLinks}
          readOnly={readOnly}
        />
      </div>
    </>
  );
}

function WishlistLinks({
  enabled,
  readOnly,
}: {
  enabled: boolean;
  readOnly: boolean;
}) {
  const { t } = useTranslation("settings");
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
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
    <Section title={t("sharing.wishlists")}>
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <label htmlFor={id} className="font-semibold text-sm">
            {t("sharing.wishlistsLabel")}
          </label>
          <p id={`${id}-note`} className="text-ink-muted text-sm">
            {t("sharing.wishlistsNote")}
          </p>
        </div>
        <Switch
          id={id}
          aria-describedby={`${id}-note`}
          checked={allow.isPending ? allow.variables : enabled}
          disabled={readOnly}
          onCheckedChange={(checked) => {
            // Ignored while saving: disabling would drop the keyboard focus.
            if (!allow.isPending) allow.mutate(checked);
          }}
        />
      </div>
      <FormError>
        {allow.error ? errorMessage(allow.error) : undefined}
      </FormError>
      <p className="border-border border-t pt-4 text-ink-muted text-sm">
        {t("sharing.wishlistsOff")}
      </p>
    </Section>
  );
}

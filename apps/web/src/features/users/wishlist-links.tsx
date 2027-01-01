import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Switch } from "../../components/ui/switch";
import { instanceQuery } from "../../lib/session";
import { useErrorMessage } from "../../lib/use-error-message";
import { SettingRow } from "../settings/setting-row";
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
  return (
    <SettingRow
      anchor="wishlist-links"
      title={t("wishlistLinks.title")}
      hint={t(readOnly ? "wishlistLinks.demo" : "wishlistLinks.hint")}
      error={allow.error ? errorMessage(allow.error) : undefined}
    >
      {(ids) => (
        <Switch
          aria-labelledby={ids.title}
          aria-describedby={ids.hint}
          checked={allow.isPending ? allow.variables : enabled}
          pending={allow.isPending}
          disabled={readOnly}
          onCheckedChange={(checked) => allow.mutate(checked)}
        />
      )}
    </SettingRow>
  );
}

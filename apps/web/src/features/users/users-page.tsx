import { useInfiniteQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { PageHeader } from "../../components/shell/page-header";
import { LoadMore } from "../../components/ui/load-more";
import { useDocumentTitle } from "../../lib/document-title";
import { useFormat } from "../../lib/format";
import { sessionQuery } from "../../lib/session";
import { AddUserDialog } from "./add-user-dialog";
import { DefaultLanguage } from "./default-language";
import { usersQuery } from "./queries";
import { ResetPasswordDialog } from "./reset-password-dialog";
import { UserMenu } from "./user-actions";
import { WishlistLinks } from "./wishlist-links";

export function UsersPage() {
  const { t } = useTranslation("users");
  useDocumentTitle(t("title"));
  const format = useFormat();
  const users = useInfiniteQuery(usersQuery);
  const { data: session } = useSuspenseQuery(sessionQuery);

  return (
    <>
      <PageHeader title={t("title")} actions={<AddUserDialog />} />
      {users.isError ? (
        <QueryError error={users.error} onRetry={() => void users.refetch()} />
      ) : (
        <ul className="overflow-hidden rounded-xl border border-border bg-surface">
          {users.data?.pages
            .flatMap((page) => page.items)
            .map((user) => (
              <li
                key={user.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 border-border border-t px-4 py-3 first:border-t-0"
              >
                <div className="min-w-0 grow basis-48">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-semibold text-sm">
                      {user.name}
                    </span>
                    <span className="rounded-full bg-accent-tint px-2 font-medium text-accent-hover text-xs leading-[18px]">
                      {t(`roles.${user.role}`)}
                    </span>
                  </div>
                  <p className="truncate text-[13px] text-ink-muted leading-[18px]">
                    {user.email} ·{" "}
                    {t("added", { date: format.date(user.createdAt) })}
                  </p>
                </div>
                {/* Your own password is changed on the Account page. */}
                {user.id !== session?.user.id && (
                  <div className="flex items-center gap-2">
                    <ResetPasswordDialog user={user} />
                    <UserMenu user={user} />
                  </div>
                )}
              </li>
            ))}
        </ul>
      )}
      <LoadMore list={users} className="mx-auto mt-4 flex">
        {t("loadMore")}
      </LoadMore>
      <div className="mt-6 flex flex-col gap-6">
        <WishlistLinks />
        <DefaultLanguage />
      </div>
    </>
  );
}

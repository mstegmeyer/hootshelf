import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Logo } from "../../components/shell/logo";
import { Button } from "../../components/ui/button";
import { ToastProvider, ToastViewport } from "../../components/ui/toast";
import { ApiError } from "../../lib/api";
import { cn } from "../../lib/cn";
import { useDocumentTitle } from "../../lib/document-title";
import { queryKeys } from "../../lib/query-keys";
import { changeSharedMark, sharedWishlistQuery } from "./queries";
import { WishCard, wishGrid } from "./wish-card";

/** What anybody with the link sees: no sign-in, and nothing else of the app. */
export function WishPage({ token }: { token: string }) {
  return (
    <ToastProvider>
      <Wishlist token={token} />
      <ToastViewport className="bottom-[calc(env(safe-area-inset-bottom)+16px)]" />
    </ToastProvider>
  );
}

function Wishlist({ token }: { token: string }) {
  const { t } = useTranslation("wishlist");
  const { t: tCommon } = useTranslation("common");
  const { data, error, refetch } = useQuery(sharedWishlistQuery(token));
  useDocumentTitle(
    data ? t("heading", { name: data.name }) : t("page.previewTitle"),
  );

  // Also with a list shown: the link may have been switched off since.
  if (error instanceof ApiError && error.status === 404) {
    return <Notice title={t("page.goneTitle")} text={t("page.goneText")} />;
  }
  if (!data) {
    if (!error) return null;
    const tooMany = error instanceof ApiError && error.status === 429;
    return (
      <Notice
        title={t("page.failedTitle")}
        text={tooMany ? t("page.tooMany") : t("page.failedText")}
      >
        <Button variant="secondary" onClick={() => void refetch()}>
          {tCommon("errors.retry")}
        </Button>
      </Notice>
    );
  }

  const { name, own, items } = data;
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[768px] flex-col gap-3 px-4 pt-[max(24px,env(safe-area-inset-top))] pb-[max(32px,env(safe-area-inset-bottom))] md:pt-10">
      <Logo />
      <h1 className="mt-2 font-serif text-page [overflow-wrap:anywhere]">
        {t("heading", { name })}
      </h1>
      <p className="text-[15px] leading-[22px]">
        {own || items.length === 0
          ? t("page.short", { name })
          : t("page.intro", { name })}
      </p>
      {own && (
        <p className="rounded-lg bg-accent-tint px-3 py-2.5 text-sm leading-5">
          {t("page.own")}
        </p>
      )}
      {!own && items.some((item) => item.isbn) && (
        <p className="text-[13px] text-ink-muted leading-5">
          {t("page.buyNote")}
        </p>
      )}
      {items.length === 0 ? (
        <p className="mt-2 text-ink-muted text-sm leading-5">
          {t("page.empty")}
        </p>
      ) : (
        <ul className={cn("mt-3", wishGrid)}>
          {items.map((item) => (
            <WishCard
              key={item.id}
              book={{
                ...item,
                imageUrl: item.coverUrl,
                colorIndex: item.coverColorIndex,
              }}
              isbn={item.isbn}
              mark={item.mark}
              change={changeSharedMark(token, item.id)}
              listKey={queryKeys.sharedWishlist.list(token)}
            />
          ))}
        </ul>
      )}
    </main>
  );
}

function Notice({
  title,
  text,
  children,
}: {
  title: string;
  text: string;
  children?: ReactNode;
}) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[420px] flex-col items-center justify-center gap-4 px-6 py-16 text-center">
      <Logo />
      <h1 className="font-serif text-page">{title}</h1>
      <p role="alert" className="text-[15px] leading-[22px]">
        {text}
      </p>
      {children}
    </main>
  );
}

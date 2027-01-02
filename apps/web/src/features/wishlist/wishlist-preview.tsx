import { useQuery } from "@tanstack/react-query";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { buttonVariants } from "../../components/ui/button";
import { cn } from "../../lib/cn";
import { useHeld } from "../../lib/held";
import { instanceQuery, sessionQuery } from "../../lib/session";
import { sharedWishlistQuery, wishlistLinkQuery } from "./queries";
import { NotLoaded, ownLink, useOwnWishes } from "./share-dialog";
import { buyLink, WishFace, wishGrid } from "./wish-card";

/**
 * The page behind the link, drawn from one's own list: what is taken is never
 * loaded for it, so nothing here can tell.
 */
export function WishlistPreview() {
  const { t } = useTranslation("wishlist");
  const { t: tReading } = useTranslation("reading");
  const { data: session } = useQuery(sessionQuery);
  const { data: instance } = useQuery(instanceQuery);
  const linksOn = instance?.capabilities.wishlistLinks;
  const { data: link } = useQuery({
    ...wishlistLinkQuery,
    enabled: linksOn === true,
  });
  const { has } = useHeld();
  const { wishes, failed, retry } = useOwnWishes();
  const id = useId();
  // The list has no ISBNs. The page behind one's own link has them, and says
  // nothing of marks to its wisher.
  const { data: page } = useQuery({
    ...sharedWishlistQuery(link?.token ?? ""),
    enabled: !!link?.token,
  });
  const isbns = new Set(
    page?.items.filter((item) => item.isbn).map((item) => item.id),
  );
  if (failed) {
    return <NotLoaded message={t("page.failedTitle")} onRetry={retry} />;
  }
  if (!session || !wishes) return null;
  const { name } = session.user;
  // Grey only once it is known, not while asking.
  const isClosed =
    linksOn === false || has(ownLink) || (link !== undefined && !link.token);

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <section
        aria-labelledby={id}
        className={cn(
          "flex flex-col gap-3 rounded-2xl border border-border p-4",
          isClosed ? "bg-chip" : "bg-ground",
        )}
      >
        <p id={id} className="font-serif text-lg [overflow-wrap:anywhere]">
          {t("heading", { name })}
        </p>
        <p className="text-[15px] leading-[22px]">
          {t(wishes.length === 0 ? "page.short" : "page.intro", { name })}
        </p>
        {isbns.size > 0 && (
          <p className="text-[13px] text-ink-muted leading-5">
            {t("page.buyNote")}
          </p>
        )}
        {wishes.length === 0 ? (
          <p className="text-ink-muted text-sm">{t("page.empty")}</p>
        ) : (
          // Closed, only the pictures and the buttons lose their colour.
          <ul className={cn(wishGrid, isClosed && "[&_li>div]:grayscale")}>
            {wishes.map(({ id, book }) => (
              <WishFace
                key={id}
                id={book.id}
                title={book.title}
                authors={book.authors}
                imageUrl={book.thumbnailUrl}
              >
                {/* Looks like the button and is none. */}
                <span
                  className={cn(
                    buttonVariants(),
                    "pointer-events-none w-full px-2 text-center",
                  )}
                >
                  {t("mark.take")}
                </span>
                {isbns.has(id) && (
                  <span className={buyLink}>{tReading("buy.link")}</span>
                )}
              </WishFace>
            ))}
          </ul>
        )}
      </section>
      <p className="text-[13px] text-ink-muted leading-5">
        {isClosed ? t("preview.closed") : t("preview.between")}
      </p>
    </div>
  );
}

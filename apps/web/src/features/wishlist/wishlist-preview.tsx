import { useQuery } from "@tanstack/react-query";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { buttonVariants } from "../../components/ui/button";
import { cn } from "../../lib/cn";
import { useHeld } from "../../lib/held";
import { instanceQuery, sessionQuery } from "../../lib/session";
import { wishlistLinkQuery } from "./queries";
import { ownLink, useOwnWishes } from "./share-dialog";
import { WishFace, wishGrid } from "./wish-card";

/**
 * The page behind the link, drawn from one's own list: what is taken is never
 * loaded for it, so nothing here can tell.
 */
export function WishlistPreview() {
  const { t } = useTranslation("wishlist");
  const { data: session } = useQuery(sessionQuery);
  const { data: instance } = useQuery(instanceQuery);
  const linksOn = instance?.capabilities.wishlistLinks;
  const { data: link } = useQuery({
    ...wishlistLinkQuery,
    enabled: linksOn === true,
  });
  const { has } = useHeld();
  const wishes = useOwnWishes();
  const id = useId();
  if (!session || !wishes) return null;
  // Grey only once it is known, not while asking.
  const isClosed =
    linksOn === false || has(ownLink) || (link !== undefined && !link.token);

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <section
        aria-labelledby={id}
        className={cn(
          "flex flex-col gap-3 rounded-2xl border border-border bg-ground p-4",
          isClosed && "opacity-60 grayscale",
        )}
      >
        <p id={id} className="font-serif text-lg [overflow-wrap:anywhere]">
          {t("heading", { name: session.user.name })}
        </p>
        {wishes.length === 0 ? (
          <p className="text-ink-muted text-sm">{t("page.empty")}</p>
        ) : (
          <ul className={wishGrid}>
            {wishes.map(({ id, book }) => (
              <WishFace
                key={id}
                id={id}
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

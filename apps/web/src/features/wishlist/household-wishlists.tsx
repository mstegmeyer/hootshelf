import { useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "@tanstack/react-router";
import { useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useHeld } from "../../lib/held";
import { queryKeys } from "../../lib/query-keys";
import { heldBook } from "../books/removal";
import { Section, SectionError } from "../people/section";
import { changeHouseholdMark, householdWishlistsQuery } from "./queries";
import { WishCard, wishGrid } from "./wish-card";

type Wish = NonNullable<
  Awaited<ReturnType<NonNullable<typeof householdWishlistsQuery.queryFn>>>
>["items"][number]["wishes"][number];

function WishList({ wishes }: { wishes: Wish[] }) {
  return (
    <ul className={wishGrid}>
      {wishes.map((wish) => (
        <WishCard
          key={wish.id}
          book={{ ...wish.book, imageUrl: wish.book.thumbnailUrl }}
          title={
            <Link
              to="/books/$bookId"
              params={{ bookId: wish.book.id }}
              className="text-ink no-underline hover:text-ink hover:underline"
            >
              {wish.book.title}
            </Link>
          }
          isbn={wish.isbn}
          mark={wish.mark}
          change={changeHouseholdMark(wish.id)}
          listKey={queryKeys.reading.householdWishlists()}
        />
      ))}
    </ul>
  );
}

/** One other member's wishlist, on their page. Nothing when they wish for nothing. */
export function MemberWishes({ userId }: { userId: string }) {
  const { t } = useTranslation(["wishlist", "reading"]);
  const query = useQuery(householdWishlistsQuery);
  const { has } = useHeld();
  const list = query.data?.items.find(({ user }) => user.id === userId);
  const wishes = (list?.wishes ?? []).filter(
    ({ book }) => !has(heldBook(book.id)),
  );
  const isShown = wishes.length > 0;
  const section = useRef<HTMLElement>(null);
  // The router looks for it before it is there.
  const isLinked = useLocation({ select: ({ hash }) => hash === "wishes" });
  useLayoutEffect(() => {
    if (isLinked && isShown) section.current?.scrollIntoView();
  }, [isLinked, isShown]);

  if (query.isLoadingError) return <SectionError queries={[query]} />;
  if (!list || !isShown) return null;
  return (
    <Section
      ref={section}
      id="wishes"
      title={t("heading", { name: list.user.name })}
      beside={
        <span className="font-sans text-ink-muted text-sm">
          {t("household.count", { count: wishes.length })}
        </span>
      }
    >
      {wishes.some((wish) => wish.isbn && wish.mark !== "taken") && (
        <p className="-mt-2 text-[13px] text-ink-muted leading-5">
          {t("reading:buy.note")}
        </p>
      )}
      <WishList wishes={wishes} />
    </Section>
  );
}

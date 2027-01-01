import { useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "@tanstack/react-router";
import { useId, useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { useHeld } from "../../lib/held";
import { queryKeys } from "../../lib/query-keys";
import { heldBook } from "../books/removal";
import { Section, SectionError } from "../people/section";
import { MemberAvatar } from "../reading/member-avatar";
import { changeHouseholdMark, householdWishlistsQuery } from "./queries";
import { WishCard } from "./wish-card";

const panel =
  "rounded-xl border border-border bg-surface px-4 py-5 text-ink-muted text-sm leading-5";

/** The other members' wishlists, with what is taken. */
export function HouseholdWishlists() {
  const { t } = useTranslation("wishlist");
  const { t: tCommon } = useTranslation("common");
  const { t: tReading } = useTranslation("reading");
  const { data, isError, refetch } = useQuery(householdWishlistsQuery);
  const id = useId();

  if (!data) {
    if (!isError) return null;
    return (
      <div className={panel}>
        <p role="alert">{t("household.notLoaded")}</p>
        <Button
          variant="secondary"
          onClick={() => void refetch()}
          className="mt-2"
        >
          {tCommon("errors.retry")}
        </Button>
      </div>
    );
  }
  if (data.items.length === 0) {
    return <p className={panel}>{t("household.empty")}</p>;
  }
  const offersToBuy = data.items.some(({ wishes }) =>
    wishes.some((wish) => wish.isbn && wish.mark !== "taken"),
  );
  const lists = data.items.map(({ user, wishes }) => (
    <section
      key={user.id}
      aria-labelledby={`${id}-${user.id}`}
      className="flex flex-col gap-3"
    >
      <div className="flex items-center gap-2.5">
        <MemberAvatar name={user.name} own={false} />
        <h2
          id={`${id}-${user.id}`}
          className="min-w-0 font-semibold font-serif text-lg leading-6 [overflow-wrap:anywhere]"
        >
          {user.name}
        </h2>
        <span className="shrink-0 text-[13px] text-ink-muted">
          {t("household.count", { count: wishes.length })}
        </span>
      </div>
      <WishList wishes={wishes} />
    </section>
  ));
  return (
    <>
      {offersToBuy && (
        <p className="-mt-3 -mb-2 text-[13px] text-ink-muted leading-5">
          {tReading("buy.note")}
        </p>
      )}
      {lists}
    </>
  );
}

type Wish = NonNullable<
  Awaited<ReturnType<NonNullable<typeof householdWishlistsQuery.queryFn>>>
>["items"][number]["wishes"][number];

function WishList({ wishes }: { wishes: Wish[] }) {
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(380px,100%),1fr))] gap-2.5">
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

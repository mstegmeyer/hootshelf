import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { queryKeys } from "../../lib/query-keys";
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

import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { UserPlus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { buttonVariants } from "../../components/ui/button";
import { useHeld } from "../../lib/held";
import { sessionQuery } from "../../lib/session";
import { BookCover } from "../books/book-cover";
import { heldBook } from "../books/removal";
import { currentQuery, householdCurrentQuery } from "../reading/queries";
import { membersQuery } from "../statistics/queries";
import { Avatar } from "./avatar";
import { memberPage } from "./links";
import { Section, SectionError } from "./section";

type Reads = {
  id: string;
  title: string;
  authors: string[];
  thumbnailUrl: string | null;
};

/** Everyone in the household with what they read, oneself first. */
export function AtHome({ hidden }: { hidden: boolean }) {
  const { t } = useTranslation("people");
  const { data: session } = useQuery(sessionQuery);
  const members = useQuery(membersQuery);
  const own = useQuery(currentQuery);
  const household = useQuery(householdCurrentQuery);
  const queries = [members, own, household];
  const { has } = useHeld();
  const isYou = ({ id }: { id: string }) => id === session?.user.id;
  const readBy = (member: { id: string }) =>
    (isYou(member)
      ? (own.data?.items ?? [])
      : (household.data?.items ?? []).filter(
          ({ user }) => user.id === member.id,
        )
    ).flatMap(({ book }) => (has(heldBook(book.id)) ? [] : book));
  const everyone = members.data ?? [];

  return (
    <Section
      title={t("home.title")}
      hidden={hidden}
      action={
        session?.user.role === "admin" && (
          <Link
            to="/settings/users"
            className={buttonVariants({ variant: "secondary", size: "small" })}
          >
            <UserPlus aria-hidden size={16} />
            {t("home.invite")}
          </Link>
        )
      }
    >
      {queries.some((query) => query.isLoadingError) ? (
        <SectionError queries={queries} />
      ) : (
        <ul className="grid @min-[34rem]:grid-cols-2 @min-[52rem]:grid-cols-3 gap-x-9 gap-y-[30px]">
          {queries.some((query) => query.isPending) ? (
            <MemberPlaceholder />
          ) : (
            [
              ...everyone.filter(isYou),
              ...everyone.filter((member) => !isYou(member)),
            ].map((member) => (
              <MemberCard
                key={member.id}
                member={member}
                isYou={isYou(member)}
                reads={readBy(member)}
              />
            ))
          )}
        </ul>
      )}
    </Section>
  );
}

/** Somebody in the household, with what they read. The card leads to their page. */
function MemberCard({
  member: { id, name },
  isYou,
  reads,
}: {
  member: { id: string; name: string };
  isYou: boolean;
  /** The latest first. */
  reads: Reads[];
}) {
  const { t } = useTranslation("people");
  const title = reads[0]?.title;
  return (
    <li className="relative flex min-w-0 flex-col gap-3 rounded-card">
      <div className="flex gap-4">
        <Avatar id={id} name={name} className="size-14 text-[21px]" />
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <h3 className="font-[560] font-serif text-[21px] leading-7">
            <Link
              {...memberPage(id, isYou)}
              className="text-ink no-underline after:absolute after:inset-0 after:rounded-card hover:text-ink hover:underline"
            >
              {isYou ? t("home.you") : name}
            </Link>
          </h3>
          <p className="text-ink-muted">
            {title === undefined
              ? t(isYou ? "home.youReadNothing" : "home.readsNothing")
              : t(isYou ? "home.youRead" : "home.reads", { title })}
          </p>
        </div>
      </div>
      {reads.length > 0 && (
        <div className="flex gap-3">
          {reads.slice(0, 2).map((book) => (
            <Link
              key={book.id}
              to="/books/$bookId"
              params={{ bookId: book.id }}
              aria-label={book.title}
              className="relative"
            >
              <BookCover
                id={book.id}
                title={book.title}
                authors={book.authors}
                imageUrl={book.thumbnailUrl}
                size="small"
                className="h-[111px] w-[74px]"
              />
            </Link>
          ))}
        </div>
      )}
    </li>
  );
}

/** As high as somebody who reads a book. */
function MemberPlaceholder() {
  return (
    <li aria-hidden className="flex h-[179px] items-start gap-4">
      <span className="size-14 animate-pulse rounded-full bg-chip" />
      <span className="h-6 w-24 animate-pulse rounded bg-chip" />
    </li>
  );
}

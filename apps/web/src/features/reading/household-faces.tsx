import { firstLine, fromIsoDate } from "@hootshelf/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Dialog, DialogContent } from "../../components/ui/dialog";
import { cn } from "../../lib/cn";
import { useFormat } from "../../lib/format";
import { coverColor } from "../books/book-cover";
import { StatusLine } from "../books/status-line";
import { householdQuery } from "./queries";
import { Stars } from "./stars";

const shownFaces = 4;

function Face({
  id,
  name,
  isReading = false,
}: {
  id: string;
  name: string;
  isReading?: boolean;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-full border-2 border-transparent font-semibold text-sm text-white",
        isReading && "border-white",
      )}
      style={{ background: coverColor(id) }}
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );
}

/**
 * Who at home knows the book: a ring while reading, the stars given. A press
 * says what each of them did with it; nothing while nobody has.
 */
export function HouseholdFaces({ bookId }: { bookId: string }) {
  const { t } = useTranslation(["reading", "books"]);
  const format = useFormat();
  const { data: members = [] } = useQuery(householdQuery(bookId));
  const [open, setOpen] = useState(false);
  if (members.length === 0) return null;

  const describe = (member: (typeof members)[number]) => {
    if (member.status === "read") {
      if (!member.endedOn) return t("statuses.read");
      const month = format.monthYear(fromIsoDate(member.endedOn));
      return (
        <StatusLine icon="finished" label={t("household.readOn", { month })}>
          {month}
        </StatusLine>
      );
    }
    if (member.status === "reading" && member.startedOn) {
      return t("household.readingSince", {
        date: format.date(fromIsoDate(member.startedOn)),
      });
    }
    return t(`statuses.${member.status}`);
  };
  const spoken = members
    .map((member) =>
      member.rating !== null
        ? t("books:head.stars", {
            name: member.user.name,
            rating: member.rating,
          })
        : `${member.user.name}, ${t(`statuses.${member.status}`)}`,
    )
    .join("; ");

  return (
    <>
      <button
        type="button"
        aria-label={`${t("books:head.faces")}: ${spoken}`}
        onClick={() => setOpen(true)}
        className="flex min-h-11 cursor-pointer items-start gap-2.5 self-start rounded-control"
      >
        {members.slice(0, shownFaces).map(({ user, status, rating }) => (
          <span key={user.id} className="flex flex-col items-center gap-0.5">
            <Face
              id={user.id}
              name={user.name}
              isReading={status === "reading"}
            />
            {rating !== null && (
              <span className="text-[13px] leading-4">{rating} ★</span>
            )}
          </span>
        ))}
        {members.length > shownFaces && (
          <span className="font-semibold text-[15px] leading-10">
            +{members.length - shownFaces}
          </span>
        )}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title={t("household.title")} layout="sheet">
          <ul className="flex flex-col gap-3">
            {members.map((member) => (
              <li key={member.user.id} className="flex items-center gap-3">
                <Face id={member.user.id} name={member.user.name} />
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-semibold text-sm leading-5">
                    {member.user.name}
                  </span>
                  <span className="text-[13px] text-ink-muted leading-[18px]">
                    {describe(member)}
                  </span>
                  {member.rating !== null && <Stars rating={member.rating} />}
                  {member.note && (
                    <span className="truncate text-[13px] leading-[18px]">
                      {firstLine(member.note)}
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  );
}

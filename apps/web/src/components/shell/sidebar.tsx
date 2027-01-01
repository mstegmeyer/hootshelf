import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { membersQuery } from "../../features/statistics/queries";
import { buttonVariants } from "../ui/button";
import { AccountMenu } from "./account-menu";
import { Logo } from "./logo";
import { navItems } from "./nav";

export function Sidebar() {
  const { t } = useTranslation();
  const { data: members } = useQuery(membersQuery);
  const hasHousehold = (members?.length ?? 0) > 1;
  const visibleItems = navItems.filter(
    ({ key }) => key !== "household" || hasHousehold,
  );
  return (
    <nav
      aria-label={t("nav.main")}
      className="flex h-full flex-col gap-5 px-4 py-6"
    >
      <Link
        to="/library"
        className="px-2 text-white no-underline hover:text-white"
      >
        <Logo />
      </Link>
      <Link
        to="."
        search={(prev) => ({ ...prev, add: true })}
        data-add-book
        className={buttonVariants({ variant: "glass" })}
      >
        <Plus aria-hidden size={16} strokeWidth={2.25} />
        {t("nav.addBook")}
      </Link>
      <ul className="flex flex-col gap-1.5">
        {visibleItems.map(({ key, to, icon: Icon }) => (
          <li key={key}>
            <Link
              to={to}
              className="flex h-10 items-center gap-3 rounded-full px-3 font-medium text-sm text-white/86 no-underline hover:bg-white/7 hover:text-white data-[status=active]:bg-white data-[status=active]:font-semibold data-[status=active]:text-pine"
            >
              <Icon aria-hidden size={18} strokeWidth={1.75} />
              {t(`nav.${key}`)}
            </Link>
          </li>
        ))}
      </ul>
      <div className="mt-auto border-white/15 border-t pt-4">
        <AccountMenu variant="sidebar" />
      </div>
    </nav>
  );
}

import {
  onlineManager,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import {
  ChevronsUpDown,
  FolderInput,
  Globe,
  Heart,
  LogOut,
  MapPin,
  Tags,
  UserRound,
  Users,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { usePlayer } from "../../features/audiobooks/player";
import { membersQuery } from "../../features/statistics/queries";
import { type Language, languages } from "../../i18n";
import { api, unwrap } from "../../lib/api";
import { isUnauthorizedError } from "../../lib/query-client";
import { sessionQuery } from "../../lib/session";
import { clearUserStorage } from "../../lib/storage";
import {
  parseTheme,
  saveTheme,
  storedTheme,
  type ThemeChoice,
  themeChoices,
} from "../../lib/theme";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu";
import { useToast } from "../ui/toast";

function Avatar({ name, size }: { name: string; size: "sm" | "md" }) {
  return (
    <span
      aria-hidden
      className={
        size === "sm"
          ? "flex size-7 items-center justify-center rounded-full bg-ink font-semibold text-[13px] text-on-ink"
          : "flex size-[34px] items-center justify-center rounded-full bg-ink font-semibold text-sm text-on-ink"
      }
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );
}

/** The account menu: a full-width row in the sidebar, an avatar at phone width. */
export function AccountMenu({ variant }: { variant: "sidebar" | "avatar" }) {
  const { t, i18n } = useTranslation([
    "common",
    "account",
    "catalogues",
    "genres",
    "imports",
    "support",
  ]);
  const { data: session } = useSuspenseQuery(sessionQuery);
  const { data: members } = useQuery(membersQuery);
  const hasHousehold = (members?.length ?? 0) > 1;
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const router = useRouter();
  const player = usePlayer();
  const toast = useToast();
  const name = session?.user.name ?? "";
  const [theme, setTheme] = useState<ThemeChoice>(storedTheme);

  const signOut = async () => {
    // Flush the last listening position before the session is invalidated.
    // Offline it would wait for the connection, and nothing would happen.
    if (onlineManager.isOnline()) await player.flush();
    // Load the login page's code before the URL changes. If the visitor leaves
    // while that chunk is still loading, Safari aborts it and the router takes
    // the failed import for a new deployment and reloads, hijacking their
    // navigation.
    const [signedOut] = await Promise.allSettled([
      unwrap(api.session.$delete()),
      router.loadRouteChunk(router.routesByPath["/login"]),
    ]);
    // An expired session is signed out already.
    if (
      signedOut.status === "rejected" &&
      !isUnauthorizedError(signedOut.reason)
    ) {
      toast({ message: t("account.signOutFailed") });
      return;
    }
    await player.close({ save: false });
    clearUserStorage();
    queryClient.clear();
    await navigate({ to: "/login" });
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t("account.menu", { name })}
        className={
          variant === "sidebar"
            ? "flex h-11 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2 text-left font-medium text-ink text-sm hover:bg-accent-tint/60"
            : "flex size-11 cursor-pointer items-center justify-end"
        }
      >
        {variant === "sidebar" ? (
          <>
            <Avatar name={name} size="sm" />
            <span className="flex-1 truncate">{name}</span>
            <ChevronsUpDown aria-hidden size={16} className="text-ink-muted" />
          </>
        ) : (
          <Avatar name={name} size="md" />
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align={variant === "sidebar" ? "start" : "end"}>
        <DropdownMenuLabel>{t("account.language")}</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={i18n.resolvedLanguage}
          onValueChange={(language) => i18n.changeLanguage(language)}
        >
          {Object.entries(languages).map(([code, label]) => (
            <DropdownMenuRadioItem
              key={code}
              value={code}
              lang={code as Language}
            >
              {label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>{t("account.appearance")}</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={theme}
          onValueChange={(value) => {
            const choice = parseTheme(value);
            setTheme(choice);
            saveTheme(choice);
          }}
        >
          {themeChoices.map((choice) => (
            <DropdownMenuRadioItem key={choice} value={choice}>
              {t(
                choice === "auto"
                  ? "account.appearanceAuto"
                  : choice === "light"
                    ? "account.appearanceLight"
                    : "account.appearanceDark",
              )}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        {/* The tab bar has no room for Household or Locations, so on phones they are here. */}
        {variant === "avatar" && hasHousehold && (
          <DropdownMenuItem asChild>
            <Link to="/household">
              <Users aria-hidden size={16} />
              {t("nav.household")}
            </Link>
          </DropdownMenuItem>
        )}
        {variant === "avatar" && (
          <DropdownMenuItem asChild>
            <Link to="/locations">
              <MapPin aria-hidden size={16} />
              {t("nav.locations")}
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem asChild>
          <Link to="/genres">
            <Tags aria-hidden size={16} />
            {t("genres:title")}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/account">
            <UserRound aria-hidden size={16} />
            {t("account:title")}
          </Link>
        </DropdownMenuItem>
        {session?.user.role === "admin" && (
          <DropdownMenuItem asChild>
            <Link to="/users">
              <Users aria-hidden size={16} />
              {t("account.users")}
            </Link>
          </DropdownMenuItem>
        )}
        {session?.user.role === "admin" && (
          <DropdownMenuItem asChild>
            <Link to="/catalogues">
              <Globe aria-hidden size={16} />
              {t("catalogues:menu")}
            </Link>
          </DropdownMenuItem>
        )}
        {session?.user.role === "admin" && (
          <DropdownMenuItem asChild>
            <Link to="/import">
              <FolderInput aria-hidden size={16} />
              {t("imports:menu")}
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem asChild>
          <a
            href="https://github.com/sponsors/mstegmeyer"
            target="_blank"
            rel="noreferrer"
          >
            <Heart aria-hidden size={16} />
            {t("support:menu")}
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={signOut}>
          <LogOut aria-hidden size={16} />
          {t("account.signOut")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

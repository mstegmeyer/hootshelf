import {
  onlineManager,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import { Heart, LogOut, Settings, Smartphone } from "lucide-react";
import { useId, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { phoneAppSectionId } from "../../features/account/phone-app";
import { activities } from "../../features/activity/activities";
import { usePlayer } from "../../features/audiobooks/player";
import { awaitAllMoves } from "../../features/reading/open-moves";
import { api, unwrap } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { useHeldDeletions } from "../../lib/held";
import { isUnauthorizedError } from "../../lib/query-client";
import { sessionQuery } from "../../lib/session";
import { clearUserStorage } from "../../lib/storage";
import {
  parseTheme,
  saveTheme,
  storedTheme,
  subscribeTheme,
  themeChoices,
} from "../../lib/theme";
import { Button } from "../ui/button";
import { Dialog, DialogClose, DialogContent, DialogFooter } from "../ui/dialog";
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
          ? "flex size-7 items-center justify-center rounded-full bg-white font-semibold text-[13px] text-pine"
          : "flex size-[34px] items-center justify-center rounded-full bg-ink font-semibold text-sm text-on-ink"
      }
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );
}

/** The account menu: a full-width row in the rail, an avatar at phone width. */
export function AccountMenu({ variant }: { variant: "rail" | "avatar" }) {
  const { t } = useTranslation(["common", "settings", "support", "activity"]);
  const { data: session } = useSuspenseQuery(sessionQuery);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const router = useRouter();
  const player = usePlayer();
  const toast = useToast();
  const { flush } = useHeldDeletions();
  const name = session?.user.name ?? "";
  const theme = useSyncExternalStore(subscribeTheme, () => storedTheme());

  const format = useFormat();
  const textId = useId();
  const [isAsking, setAsking] = useState(false);
  /** What signing out would stop, in words. */
  const [stops, setStops] = useState("");

  const askOrSignOut = () => {
    const running = new Set(
      activities
        .get()
        .filter(({ state }) => state === "running")
        .map(({ kind }) => t(`activity:running.${kind}`)),
    );
    if (running.size === 0) {
      void signOut();
      return;
    }
    setStops(format.list([...running]));
    setAsking(true);
  };

  const signOut = async () => {
    // Afterwards the server would refuse the deletions and places that still wait.
    await flush();
    await awaitAllMoves();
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
      toast({ message: t("account.signOutFailed"), tone: "error" });
      return;
    }
    await player.close({ save: false });
    clearUserStorage();
    queryClient.clear();
    await navigate({ to: "/login" });
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={t("account.menu", { name })}
          className={
            variant === "rail"
              ? "flex h-11 w-full cursor-pointer items-center gap-[11px] rounded-[13px] px-2 text-left font-semibold text-white hover:bg-white/10 forced-colors:border"
              : "flex size-11 cursor-pointer items-center justify-end"
          }
        >
          {variant === "rail" ? (
            <>
              <Avatar name={name} size="sm" />
              <span className="flex-1 truncate">{name}</span>
            </>
          ) : (
            <Avatar name={name} size="md" />
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent align={variant === "rail" ? "start" : "end"}>
          <DropdownMenuLabel>{t("account.appearance")}</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            aria-label={t("account.appearance")}
            value={theme}
            onValueChange={(value) => {
              saveTheme(parseTheme(value));
            }}
            className="mx-1 flex gap-0.5 rounded-control bg-chip p-0.5"
          >
            {themeChoices.map((choice) => (
              <DropdownMenuRadioItem
                key={choice}
                value={choice}
                // A segment shows which one is chosen, not a dot.
                className="flex-1 justify-center px-2.5 text-sm data-[state=checked]:bg-thumb data-[state=checked]:shadow-sm data-[highlighted]:data-[state=unchecked]:bg-chip-hover [&>span]:hidden forced-colors:data-[state=checked]:border-3"
              >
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
          <DropdownMenuItem asChild>
            <Link to="/settings">
              <Settings aria-hidden size={16} />
              {t("settings:title")}
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link to="/settings/devices" hash={phoneAppSectionId}>
              <Smartphone aria-hidden size={16} />
              {t("account.connectPhone")}
            </Link>
          </DropdownMenuItem>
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
          <DropdownMenuItem onSelect={askOrSignOut}>
            <LogOut aria-hidden size={16} />
            {t("account.signOut")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={isAsking} onOpenChange={setAsking}>
        <DialogContent title={t("account.signOutAnyway")} describedBy={textId}>
          <p id={textId} className="text-sm">
            {t("account.signOutStops", { what: stops })}
          </p>
          <DialogFooter>
            <Button
              onClick={() => {
                setAsking(false);
                void signOut();
              }}
            >
              {t("account.signOut")}
            </Button>
            <DialogClose asChild>
              <Button variant="secondary">{t("form.cancel")}</Button>
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

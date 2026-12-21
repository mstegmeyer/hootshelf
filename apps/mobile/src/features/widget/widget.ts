import { requireOptionalNativeModule } from "expo";
import { subscribe } from "../../data/version.ts";
import {
  type WidgetBook,
  widgetBooks,
  widgetSnapshot,
} from "../../data/widget.ts";
import i18n from "../../i18n.ts";
import { localDb } from "../../local-db.ts";
import { thumbnailFile } from "../books/thumbnails.ts";
import {
  getSession,
  isSignedIn,
  onSessionChange,
  onSessionReset,
} from "../session/session.ts";

type HomeWidgetModule = {
  /** `covers` maps a file name in the widget's folder to a `file://` URI. */
  write(json: string, covers: Record<string, string>): Promise<void>;
  clear(): Promise<void>;
};

// Looked up per call so a build without the native module still starts.
const native = () =>
  requireOptionalNativeModule<HomeWidgetModule>("HomeWidget");

// What the widget holds: the last snapshot written, or `cleared`.
const cleared = "cleared";
let last: string | null = null;

/**
 * Writes the home-screen widget's snapshot from the local copy: the books
 * being read, worded in the interface language, and the covers already on
 * the phone. Writes nothing when the snapshot is unchanged.
 */
export function syncWidget(): void {
  const session = getSession();
  // Signing out empties the copy before the session changes, which writes an
  // empty snapshot first: the session's change then clears it.
  if (!isSignedIn(session) || !session.user) {
    if (last !== cleared) clearWidget();
    return;
  }
  const books = widgetBooks(localDb, session.user.id);
  // Under the thumbnail's own name, which carries the cover's version: a
  // new cover changes the snapshot and is copied again.
  const covers: Record<string, string> = {};
  const coverOf = new Map<WidgetBook, string>();
  for (const book of books) {
    const file = book.thumbnailUrl ? thumbnailFile(book.thumbnailUrl) : null;
    if (!file) continue;
    const name = file.slice(file.lastIndexOf("/") + 1);
    covers[name] = file;
    coverOf.set(book, name);
  }
  const t = i18n.getFixedT(null, ["widget", "common"]);
  const snapshot = widgetSnapshot(
    books,
    {
      pageOf: (page, total) => t("widget:pageOf", { page, total }),
      page: (page) => t("widget:page", { page }),
      left: (ms) => {
        const minutes = Math.ceil(ms / 60_000);
        const hours = Math.floor(minutes / 60);
        const time =
          hours === 0
            ? t("common:duration.minutes", { minutes })
            : t("common:duration.hoursMinutes", {
                hours,
                minutes: minutes % 60,
              });
        return t("widget:left", { time });
      },
      notStarted: t("widget:notStarted"),
      empty: t("widget:empty"),
    },
    (book) => coverOf.get(book) ?? null,
  );
  const json = JSON.stringify(snapshot);
  if (json === last) return;
  last = json;
  void native()
    ?.write(json, covers)
    .catch(() => {
      last = null;
    });
}

/** Empties the widget: signed out, or before someone else's copy is loaded. */
function clearWidget(): void {
  last = cleared;
  void native()
    ?.clear()
    .catch(() => {
      last = null;
    });
}

onSessionReset(clearWidget);
onSessionChange(syncWidget);
subscribe(syncWidget);
i18n.on("languageChanged", syncWidget);

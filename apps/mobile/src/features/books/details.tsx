import {
  actionTimes,
  type DetailKey,
  type DetailRow,
  detailRows,
} from "@hootshelf/core";
import { useNavigation, usePathname } from "expo-router";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { AppState, StyleSheet, useWindowDimensions, View } from "react-native";
import { listGenres } from "../../data/genres.ts";
import { type BookDetail, getBook } from "../../data/library.ts";
import { narratorsFormat } from "../../data/pull.ts";
import { useFormat } from "../../format.ts";
import { localDb } from "../../local-db.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useGenreName } from "../genres/genre-name.ts";
import { ApiError, callServer } from "../server/call.ts";
import { useSession } from "../session/session.ts";
import { AlertText, useAnnounce } from "../shell/announce.tsx";
import { openBook } from "../shell/chosen-book.ts";
import { EditRow } from "../shell/edit-row.tsx";
import { feel } from "../shell/feel.ts";
import { RowButton, TextButton } from "../shell/form-controls.tsx";
import { largeTextScale } from "../shell/layout.ts";
import { useScreenReader } from "../shell/screen-reader.ts";
import { showSnackbar } from "../shell/snackbar.tsx";
import { usePickSheet } from "../shell/use-pick-sheet.ts";
import { afterActive } from "../shell/while-active.ts";
import {
  refresh,
  refreshCopy,
  useServerReachable,
  useSyncState,
} from "../sync/refresh.ts";
import { useBookErrorMessage } from "./add-book-flow.ts";
import {
  CompareButton,
  CompareOffer,
  ReloadButton,
  useCanCompare,
  useCompare,
} from "./compare-details.tsx";
import {
  createDetailEditor,
  type DetailEditor,
  type DetailState,
} from "./detail-editor.ts";
import { DetailField } from "./detail-field.tsx";
import { useIsLeaving } from "./hold-removal.ts";
import { Section } from "./section.tsx";
import { sourceNames } from "./source-names.ts";

// Kept while the app runs, so that a refused text is there when the book is
// opened again.
const editors = new Map<string, DetailEditor>();

function editorOf(userId: string, book: BookDetail) {
  const { id } = book;
  const key = `${userId}/${id}`;
  let editor = editors.get(key);
  if (!editor) {
    // A removed book is still what was last read of it.
    let last = book;
    editor = createDetailEditor({
      send: async (change) => {
        try {
          await callServer((api) =>
            api.books[":id"].$patch({ param: { id }, json: change }),
          );
        } catch (error) {
          feel("failed");
          throw error;
        }
        feel("done");
        await refreshCopy();
      },
      read: () => {
        last = getBook(localDb, id) ?? last;
        return last;
      },
      refresh,
    });
    editors.set(key, editor);
  }
  return editor;
}

function useReason() {
  const { t } = useTranslation("books");
  const bookErrorMessage = useBookErrorMessage();
  return (reason: NonNullable<DetailState["errors"][DetailKey]>) => {
    if (typeof reason === "string") {
      return reason === "isbnInvalid"
        ? t("form.isbnInvalid")
        : t(`detail.reason.${reason}`);
    }
    if (reason instanceof ApiError && reason.code === "beyond_last_page") {
      return t("detail.readToPage", { page: Number(reason.details.page) });
    }
    if (reason instanceof ApiError && reason.code === "isbn_taken") {
      const other = getBook(localDb, String(reason.details.bookId));
      if (other) return t("detail.isbnOf", { title: other.title });
    }
    return bookErrorMessage(reason);
  };
}

/** The book's details, each changed where it is read. */
export function Details({ book }: { book: BookDetail }) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["books", "genres", "series", "common"]);
  const format = useFormat();
  const genreName = useGenreName();
  const genres = useLocalData(listGenres);
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale > largeTextScale;
  const reachable = useServerReachable();
  const isLeaving = useIsLeaving(book);
  const editable = reachable && !isLeaving;
  const hasNarrators = useSyncState().format >= narratorsFormat;
  const canCompare = useCanCompare();
  const compare = useCompare(book);
  const pathname = usePathname();
  const reasonText = useReason();
  const pick = usePickSheet();
  // The one who signs in next starts with nothing typed.
  const editor = editorOf(useSession().user?.id ?? "", book);
  const state = useSyncExternalStore(editor.subscribe, editor.state);
  // Only a press raises the keyboard, not a row left open from before.
  const [focused, setFocused] = useState<DetailKey | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useSaveOnLeaving(editor, reasonText);

  const rows = detailRows(book).filter(
    (row) => row.key !== "narrators" || hasNarrators,
  );
  // Asked for, a length has a row before it has a value.
  if (
    state.open?.key === "duration" &&
    !rows.some((row) => row.key === "duration")
  ) {
    rows.splice(rows.findIndex((row) => row.key === "pageCount") + 1, 0, {
      group: "edition",
      key: "duration",
      kind: "length",
      value: null,
    });
  }

  const labels: Record<DetailKey, string> = {
    title: t("form.title"),
    subtitle: t("form.subtitle"),
    authors: t("form.authors"),
    narrators: t("page.readBy"),
    sortAs: t("detail.sortedUnder"),
    series: t("series:series"),
    seriesPosition: t("series:number"),
    genreId: t("genres:genre"),
    description: t("form.description"),
    pageCount: t("form.pages"),
    duration: t("form.length"),
    publishedYear: t("detail.published"),
    language: t("form.language"),
    isbns: t("details.isbn"),
  };

  const shown = (key: DetailKey, value: DetailRow["value"]) => {
    if (value === null || value === "") return null;
    if (Array.isArray(value)) {
      if (value.length === 0) return null;
      return value.join(key === "isbns" ? " · " : ", ");
    }
    switch (key) {
      case "pageCount":
        return format.number(Number(value));
      case "duration":
        return format.length(Number(value));
      case "language":
        return format.language(String(value)) ?? String(value);
      case "genreId": {
        const genre = genres.find(({ id }) => id === value) ?? book.genre;
        return genre ? genreName(genre) : null;
      }
      default:
        return String(value);
    }
  };

  const pressed = useRef(0);
  /** Saves what is open, then opens the row or its list. */
  const open = async (row: DetailRow) => {
    const { key, kind } = row;
    pressed.current += 1;
    const mine = pressed.current;
    if (!(await editor.save()) || !mounted.current) return;
    // Two presses while a save runs would stack two sheets.
    if (mine !== pressed.current) return;
    if (kind !== "series" && kind !== "genre" && kind !== "language") {
      setFocused(key);
      await editor.open(key);
      return;
    }
    const value = String(row.value ?? "");
    const choose = (chosen: string | null) =>
      void editor.apply(key, chosen ?? "");
    if (kind === "series") {
      pick({ kind, title: labels[key], value, onPick: choose });
    } else if (kind === "genre") {
      pick({ kind, title: labels[key], value: value || null, onPick: choose });
    } else {
      pick({
        kind,
        title: labels[key],
        value,
        own: value,
        onPick: choose,
        onOther: () => {
          setFocused(key);
          void editor.open(key);
        },
      });
    }
  };

  const save = () => void editor.save();

  const row = (each: DetailRow, index: number) => {
    const { key, kind, value, fixed } = each;
    const typing = state.open?.key === key;
    const error = state.errors[key];
    const offered = compare.offer(key);
    const otherId =
      error instanceof ApiError && error.code === "isbn_taken"
        ? String(error.details.bookId)
        : null;
    return (
      <EditRow
        key={key}
        first={index === 0}
        label={labels[key]}
        value={shown(key, value)}
        empty={
          key === "title" || key === "authors" || key === "duration"
            ? undefined
            : t(`detail.empty.${key}`)
        }
        detail={fixed ? t("detail.fromAudiobook") : undefined}
        lines={key === "description" ? 2 : undefined}
        // The three fields of a length do not fit beside the label.
        stacked={stacked || (typing && kind === "length")}
        saving={state.saving.has(key)}
        onOpen={editable && !fixed ? () => void open(each) : undefined}
        onSave={save}
        field={
          typing && (
            <DetailField
              kind={kind}
              label={labels[key]}
              draft={state.open?.draft ?? ""}
              autoFocus={focused === key}
              onType={editor.type}
              onSubmit={save}
            />
          )
        }
        aside={
          state.undos[key] && (
            <Undo
              key={JSON.stringify(state.undos[key])}
              about={labels[key]}
              disabled={!editable}
              onPress={() => void editor.undo(key)}
              onOver={() => editor.expire(key)}
            />
          )
        }
      >
        {error !== undefined && (
          <View style={styles.reason}>
            <AlertText style={styles.failed}>{reasonText(error)}</AlertText>
            {typing && !state.saving.has(key) && (
              <TextButton
                label={t("common:form.cancel")}
                onPress={editor.cancel}
              />
            )}
            {otherId && (
              <TextButton
                label={t("edit.openOther")}
                onPress={() => openBook(pathname, otherId)}
              />
            )}
          </View>
        )}
        {offered !== undefined && editable && (
          <CompareOffer
            compare={compare}
            value={shown(key, offered) ?? String(offered)}
            onTake={() =>
              void editor.apply(
                key,
                Array.isArray(offered) ? offered.join("\n") : String(offered),
              )
            }
            onKeep={() => compare.keep(key)}
          />
        )}
      </EditRow>
    );
  };

  const group = (name: DetailRow["group"]) =>
    rows.filter((each) => each.group === name).map(row);
  const added = book.createdBy
    ? t("details.addedBy", {
        date: format.date(book.createdAt),
        name: book.createdBy.name,
      })
    : format.date(book.createdAt);

  return (
    <View style={styles.groups}>
      <Section title={t("detail.work")}>
        <View>{group("work")}</View>
      </Section>
      <Section title={t("detail.edition")}>
        <View>
          {group("edition")}
          <EditRow label={t("details.added")} value={added} stacked={stacked} />
          <EditRow
            label={t("details.metadata")}
            value={
              book.sources.length > 0
                ? format.list(sourceNames(t, book.sources))
                : t("details.manual")
            }
            stacked={stacked}
          />
        </View>
        {editable && !rows.some((each) => each.key === "duration") && (
          <View style={styles.addLength}>
            <TextButton
              label={t("form.addLength")}
              onPress={() => {
                setFocused("duration");
                void editor.open("duration");
              }}
            />
          </View>
        )}
        {/* The catalogues are asked by the saved ISBNs. */}
        {book.isbns.length > 0 &&
          (canCompare ? (
            <CompareButton compare={compare} disabled={!editable} />
          ) : (
            <ReloadButton bookId={book.id} disabled={!editable} />
          ))}
      </Section>
    </View>
  );
}

/** Saves the open row when the page or the app goes, and says where that failed. */
function useSaveOnLeaving(
  editor: DetailEditor,
  reasonText: ReturnType<typeof useReason>,
) {
  const navigation = useNavigation();
  const reason = useRef(reasonText);
  reason.current = reasonText;
  useEffect(() => {
    const save = () => editor.save();
    const blurred = navigation.addListener("blur", () => void save());
    const left = AppState.addEventListener("change", (state) => {
      if (state === "background") void save();
    });
    return () => {
      blurred();
      left.remove();
      void save().then((saved) => {
        editor.leave();
        const key = editor.state().open?.key;
        const error = key && editor.state().errors[key];
        if (!saved && error) {
          showSnackbar({ message: reason.current(error), tone: "error" });
        }
      });
    };
  }, [editor, navigation]);
}

/** The offer to take a saved row back, for a while. */
function Undo({
  about,
  disabled,
  onPress,
  onOver,
}: {
  about: string;
  disabled: boolean;
  onPress: () => void;
  onOver: () => void;
}) {
  const { t } = useTranslation("common");
  const screenReader = useScreenReader();
  const over = useRef(onOver);
  over.current = onOver;
  const spoken = t("action.about", { word: t("action.undo"), about });
  useAnnounce(spoken);
  useEffect(() => {
    if (screenReader) return;
    return afterActive(
      actionTimes.undo,
      () => over.current(),
      () => {},
    );
  }, [screenReader]);

  return (
    <RowButton
      label={t("action.undo")}
      accessibilityLabel={spoken}
      disabled={disabled}
      onPress={onPress}
    />
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    groups: { gap: 30 },
    reason: { alignItems: "flex-start", paddingBottom: 8 },
    failed: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: "500",
      color: colors.danger,
    },
    addLength: { alignItems: "flex-start" },
  }),
);

import { type Places, placeGenres } from "@hootshelf/core";
import { useNavigation } from "expo-router";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import {
  AppState,
  type HostInstance,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  type TextInputInstance,
  useWindowDimensions,
  View,
} from "react-native";
import {
  booksWithoutGenre,
  type GenreItem,
  libraryGenres,
} from "../../data/genres.ts";
import { corners } from "../../theme.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { NoneBox } from "../books/section.tsx";
import { forgetGenre, showGenreInLibrary } from "../library/library-query.ts";
import {
  callServer,
  errorCode,
  Unreachable,
  useErrorMessage,
} from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { useAnnounce } from "../shell/announce.tsx";
import { openLibrary } from "../shell/chosen-book.ts";
import { feel } from "../shell/feel.ts";
import { RowButton, TextButton } from "../shell/form-controls.tsx";
import { HeldRow } from "../shell/held-row.tsx";
import { largeTextScale } from "../shell/layout.ts";
import { Ring } from "../shell/ring.tsx";
import { RefusalText } from "../shell/sheet.tsx";
import { showSnackbar } from "../shell/snackbar.tsx";
import { PlatformSymbol } from "../shell/symbol.tsx";
import { useHeld } from "../sync/held.ts";
import { refreshCopy, useServerReachable } from "../sync/refresh.ts";
import { Lines, LinesTitle } from "../you/rows.tsx";
import { genreAdder } from "./genre-adder.ts";
import { useGenreName } from "./genre-name.ts";
import { genreSaver, isFinalRefusal, saveGenreNames } from "./genre-saver.ts";

type ListedGenre = GenreItem & { label: string };

/** All genres, added, renamed and deleted where they stand. */
export function GenreList() {
  const styles = useThemed(themedStyles);
  const { t, i18n } = useTranslation("genres");
  const genreName = useGenreName();
  const reachable = useServerReachable();
  const leadsToLibrary = useLeadsToLibrary();
  const genres = useLocalData(libraryGenres).map((genre) => ({
    ...genre,
    label: genreName(genre),
  }));
  const without = useLocalData(booksWithoutGenre);
  const [shown, setShown] = useState<Places | null>(null);
  const places = placeGenres(
    shown,
    genres,
    new Intl.Collator(i18n.resolvedLanguage).compare,
    () => TextInput.State.currentlyFocusedInput() != null,
  );
  if (JSON.stringify(places) !== JSON.stringify(shown)) setShown(places);
  const byId = new Map(genres.map((genre) => [genre.id, genre]));
  const inPlace = (ids: string[]) => ids.flatMap((id) => byId.get(id) ?? []);
  const used = inPlace(places.used);
  const unused = inPlace(places.unused);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "background") saveGenreNames();
    });
    return () => subscription.remove();
  }, []);

  const rows = (listed: ListedGenre[]) => (
    <Lines>
      {listed.map((genre) => (
        <GenreRow
          key={genre.id}
          genre={genre}
          onShow={leadsToLibrary ? () => showBooks(genre.id) : undefined}
        />
      ))}
    </Lines>
  );

  return (
    <View style={styles.content}>
      {!reachable && <NeedsServerHint />}
      <NewGenre />
      {without > 0 && (
        <View style={styles.without}>
          <Text style={styles.withoutText}>
            {t("withoutGenre", { count: without })}
          </Text>
          {leadsToLibrary && (
            <TextButton
              label={t("showThem")}
              onPress={() => showBooks("none")}
            />
          )}
        </View>
      )}
      {genres.length === 0 && <NoneBox text={t("empty")} />}
      {used.length > 0 && rows(used)}
      {unused.length > 0 && (
        <View>
          <LinesTitle title={t("unused")} />
          {rows(unused)}
        </View>
      )}
    </View>
  );
}

function showBooks(genreId: string) {
  showGenreInLibrary(genreId);
  openLibrary();
}

/**
 * Not when these settings lie over a book's form: leaving for the Library
 * would close it and lose what was typed there.
 */
function useLeadsToLibrary() {
  const root = useNavigation().getParent();
  return !root
    ?.getState()
    .routes.some(({ name }) => name !== "(tabs)" && name !== "you");
}

function NewGenre() {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("genres");
  const errorMessage = useErrorMessage();
  const reachable = useServerReachable();
  const field = useRef<TextInputInstance>(null);
  const [name, setName] = useState("");
  const { busy, added, refused } = useSyncExternalStore(
    genreAdder.subscribe,
    genreAdder.view,
  );
  const reason = (error: Error) =>
    errorCode(error) === "genre_exists" ? t("exists") : errorMessage(error);
  const notAdded = (refusedName: string, error: Error) =>
    t("notAdded", { name: refusedName, reason: reason(error) });

  const allNotAdded = (all: { name: string; error: Error }[]) =>
    all.map((one) => notAdded(one.name, one.error)).join(" ");

  const latest = useRef({ name, allNotAdded });
  useEffect(() => {
    latest.current = { name, allNotAdded };
  });
  useEffect(() => {
    const close = genreAdder.open((all) =>
      showSnackbar({
        message: latest.current.allNotAdded(all),
        tone: "error",
      }),
    );
    return () => close(latest.current.name);
  }, []);
  useEffect(() => {
    if (!added) return;
    feel("done");
    setName((now) => (now.trim() === added.name ? "" : now));
  }, [added]);
  useEffect(() => {
    if (refused.length) feel("failed");
  }, [refused]);
  const only = refused.length === 1 ? refused[0] : undefined;

  const submit = () => {
    const typed = name.trim();
    if (!typed) return field.current?.focus();
    if (reachable) genreAdder.add(typed);
  };

  return (
    <View>
      <View style={styles.add}>
        <TextInput
          ref={field}
          accessibilityLabel={t("newName")}
          placeholder={t("newPlaceholder")}
          placeholderTextColor={colors.inkMuted}
          value={name}
          onChangeText={(text) => {
            setName(text);
            genreAdder.dismiss();
          }}
          onSubmitEditing={submit}
          // The field stays for the next one.
          submitBehavior="submit"
          returnKeyType="done"
          maxLength={100}
          autoComplete="off"
          editable={reachable}
          style={[styles.newField, !reachable && styles.dimmed]}
        />
        <RowButton
          primary
          label={t("addSubmit")}
          busy={busy}
          // Names wait their turn, so the next one may follow at once.
          pressableWhileBusy
          disabled={!reachable}
          onPress={submit}
        />
      </View>
      <RefusalText
        message={
          only && only.name === name.trim()
            ? reason(only.error)
            : allNotAdded(refused) || null
        }
      />
    </View>
  );
}

function GenreRow({
  genre,
  onShow,
}: {
  genre: ListedGenre;
  /** Opens the Library with this genre's books. */
  onShow?: () => void;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { t } = useTranslation(["genres", "common"]);
  const errorMessage = useErrorMessage();
  const reachable = useServerReachable();
  const stacked = useWindowDimensions().fontScale > largeTextScale;
  const { hold } = useHeld();
  const name = useRef<TextInputInstance & HostInstance>(null);
  const [focused, setFocused] = useState(false);

  const saver = genreSaver(genre.id, genre.label);
  const { phase, typed, error } = useSyncExternalStore(
    saver.subscribe,
    saver.view,
  );
  const isSaved = phase === "saved";
  useAnnounce(isSaved && t("saved"));
  useEffect(() => {
    if (phase === "saved") feel("done");
    if (phase === "failed") feel("failed");
  }, [phase]);

  const reason = (refused: Error) =>
    errorCode(refused) === "genre_exists" ? t("exists") : errorMessage(refused);
  const notRenamed = useRef<(refused: Error) => string>(() => "");
  useEffect(() => {
    notRenamed.current = (refused) =>
      t("notRenamed", { name: genre.label, reason: reason(refused) });
  });
  useEffect(() => {
    const close = saver.open((refused) =>
      showSnackbar({ message: notRenamed.current(refused), tone: "error" }),
    );
    const leave = saver.look();
    return () => {
      leave();
      close();
    };
  }, [saver]);

  /** An empty field, and a refused name left a second time, give way to the old one. */
  const blur = () => {
    setFocused(false);
    const view = saver.view();
    const isRefused =
      view.phase === "failed" && view.error && isFinalRefusal(view.error);
    if (view.typed?.trim() === "" || isRefused) saver.discard();
    else void saver.save();
  };

  // Kept on the phone only: the field stays with it, marked, until it is sent.
  const isUnsent =
    typed !== null &&
    (error
      ? !isFinalRefusal(error)
      : !reachable && typed.trim() !== genre.label);
  const problem = isUnsent
    ? t("notSaved", { reason: errorMessage(error ?? new Unreachable()) })
    : error && reason(error);

  const remove = () => {
    void saver.save();
    hold({
      keys: [`genre:${genre.id}`],
      name: genre.label,
      send: async () => {
        await callServer((api) =>
          api.genres[":id"].$delete({ param: { id: genre.id } }),
        ).catch((error) => {
          // Deleted by another device already: as wished, so the filter goes too.
          if (errorCode(error) !== "not_found") throw error;
        });
        forgetGenre(genre.id);
      },
      refresh: refreshCopy,
    });
  };

  const books = t("books", { count: genre.bookCount });
  const spoken = `${genre.label}, ${books}`;

  return (
    <HeldRow
      held={`genre:${genre.id}`}
      label={t("deleted", { name: genre.label })}
      nameRef={name}
      slimStyle={styles.slim}
    >
      <View style={styles.row}>
        <View style={[styles.line, stacked && styles.stacked]}>
          <View style={[styles.nameBox, !stacked && styles.fill]}>
            {reachable || typed !== null ? (
              <TextInput
                ref={name}
                accessibilityLabel={spoken}
                accessibilityHint={t("changeName")}
                value={typed ?? genre.label}
                onChangeText={saver.type}
                onFocus={() => setFocused(true)}
                onBlur={blur}
                editable={reachable}
                returnKeyType="done"
                maxLength={100}
                autoComplete="off"
                spellCheck={false}
                style={[styles.name, focused && styles.focused]}
              />
            ) : (
              <Text ref={name} accessibilityLabel={spoken} style={styles.name}>
                {genre.label}
              </Text>
            )}
            {isSaved && (
              <View style={styles.saved} pointerEvents="none">
                <Ring phase="done" color={colors.accent} />
                <Text style={styles.savedText}>{t("saved")}</Text>
              </View>
            )}
          </View>
          <View style={styles.aside}>
            {genre.bookCount > 0 && onShow ? (
              <TextButton
                label={books}
                accessibilityLabel={t("common:action.about", {
                  word: books,
                  about: genre.label,
                })}
                onPress={onShow}
              />
            ) : (
              <Text style={styles.count}>
                {genre.bookCount > 0 ? books : t("noBooks")}
              </Text>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("common:action.about", {
                word: t("delete"),
                about: genre.label,
              })}
              accessibilityState={{ disabled: !reachable }}
              disabled={!reachable}
              onPress={remove}
              style={({ pressed }) => [
                styles.bin,
                (pressed || !reachable) && styles.dimmed,
              ]}
            >
              <PlatformSymbol name="trash" size={18} color={colors.inkMuted} />
            </Pressable>
          </View>
        </View>
        <RefusalText message={problem} />
        {isUnsent && reachable && (
          <View style={styles.retry}>
            <TextButton
              label={t("common:errors.retry")}
              onPress={() => void saver.save()}
            />
          </View>
        )}
      </View>
    </HeldRow>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    content: { gap: 16 },
    add: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      gap: 8,
    },
    newField: {
      flexGrow: 1,
      flexBasis: 180,
      minHeight: 48,
      paddingHorizontal: 14,
      borderWidth: 1,
      borderColor: colors.control,
      borderRadius: corners.control,
      fontSize: 16,
      color: colors.ink,
    },
    dimmed: { opacity: 0.5 },
    without: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      columnGap: 12,
    },
    withoutText: {
      flexShrink: 1,
      fontSize: 14,
      lineHeight: 20,
      color: colors.inkMuted,
    },
    row: {
      borderTopWidth: 1,
      borderTopColor: colors.border,
      paddingVertical: 2,
    },
    retry: { alignItems: "flex-start" },
    slim: { borderTopWidth: 1, borderTopColor: colors.border },
    line: { flexDirection: "row", alignItems: "center", gap: 4 },
    stacked: { flexDirection: "column", alignItems: "stretch" },
    nameBox: { justifyContent: "center" },
    fill: { flex: 1 },
    name: {
      minHeight: 44,
      paddingHorizontal: 8,
      paddingVertical: 8,
      marginLeft: -9,
      borderWidth: 1,
      borderColor: "transparent",
      borderRadius: corners.control,
      fontSize: 16,
      color: colors.ink,
    },
    focused: { borderColor: colors.control },
    saved: {
      position: "absolute",
      right: 6,
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      backgroundColor: colors.surface,
    },
    savedText: {
      fontSize: 13,
      lineHeight: 18,
      fontWeight: "600",
      color: colors.accent,
    },
    bin: {
      width: 44,
      height: 44,
      alignItems: "center",
      justifyContent: "center",
    },
    aside: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "flex-end",
      gap: 4,
    },
    count: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.inkMuted,
      fontVariant: ["tabular-nums"],
    },
  }),
);

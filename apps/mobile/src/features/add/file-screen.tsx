import { isInLibrary, parseBookQuery } from "@hootshelf/core";
import { useMutation } from "@tanstack/react-query";
import type { File } from "expo-file-system";
import { router, useNavigation } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import {
  type Candidate,
  lookupIsbn,
  type Staged,
  searchCatalogues,
} from "../books/add-book-flow.ts";
import { BookCover } from "../books/book-cover.tsx";
import {
  discard,
  discardUpload,
  pickEbook,
  UploadError,
} from "../books/upload-file.tsx";
import {
  ApiError,
  callServer,
  sendUpload,
  useErrorMessage,
} from "../server/call.ts";
import { getSession } from "../session/session.ts";
import { useAnnounce } from "../shell/announce.tsx";
import { openBook, rootPath } from "../shell/chosen-book.ts";
import { Field, SecondaryButton, TextButton } from "../shell/form-controls.tsx";
import { RefusalText } from "../shell/sheet.tsx";
import { showSnackbar } from "../shell/snackbar.tsx";
import { AddCard, type Start } from "./add-card.tsx";
import { byHandFrom } from "./from-candidate.ts";
import { Waiting } from "./waiting.tsx";

/** A card closed while the file was still on its way: nothing is kept of it. */
class Dropped extends Error {}

/**
 * Adding an e-book file: the system's picker, the file as it is sent, then the
 * card with what it says. The upload goes with the card unless a book took it.
 */
export function FileScreen({ locationId }: { locationId?: string }) {
  const { t } = useTranslation(["add", "books"]);
  const navigation = useNavigation();
  const rows = useThemed(themedStyles);
  const [staged, setStaged] = useState<Staged>();
  const [start, setStart] = useState<Start>();
  const [name, setName] = useState("");
  const [share, setShare] = useState(0);
  const isShown = useRef(true);
  const sent = useRef<Promise<unknown>>(undefined);
  const held = useRef<string>(undefined);
  /** The file on its way, and who chose it. */
  const sending = useRef<{ name: string; user: string | undefined }>(undefined);
  const words = useRef(t);
  words.current = t;

  useEffect(() => {
    isShown.current = true;
    return () => {
      isShown.current = false;
      const file = sending.current;
      if (file && getSession().user?.id === file.user) {
        showSnackbar({
          message: words.current("file.dropped", { name: file.name }),
          tone: "error",
        });
      }
      const id = held.current;
      if (!id) return;
      const drop = () => void discardUpload(id);
      // A book on its way takes the file with it.
      if (sent.current) sent.current.catch(drop);
      else drop();
    };
  }, []);

  const upload = useMutation({
    mutationFn: async (file: File): Promise<Staged> => {
      const user = getSession().user?.id;
      /** No upload is gone on with for another person. */
      const isOurs = () => getSession().user?.id === user;
      let id: string;
      try {
        id = await sendUpload(file, file.name, setShare);
      } finally {
        discard(file);
      }
      if (!isOurs()) throw new Dropped();
      try {
        if (!isShown.current) throw new Dropped();
        const { contents } = await callServer((api) =>
          api.uploads[":id"].$get({ param: { id } }),
        );
        if (contents?.kind !== "ebook") {
          throw new ApiError(409, "upload_incomplete", "No e-book", {});
        }
        if (!isShown.current) throw new Dropped();
        return { ...contents, id };
      } catch (error) {
        // Also a file the server refused, such as one the library has.
        if (error instanceof ApiError || error instanceof Dropped) {
          void discardUpload(id);
        }
        throw error;
      }
    },
    onSuccess: (next) => {
      held.current = next.id;
      setStaged(next);
      if (next.candidate) setStart({ candidate: next.candidate });
    },
  });

  const send = (file: File) => {
    sending.current = { name: file.name, user: getSession().user?.id };
    setName(file.name);
    setShare(0);
    upload.mutate(file, {
      onSettled: () => {
        sending.current = undefined;
      },
    });
  };
  const choose = async () => {
    const file = await pickEbook();
    if (file) send(file);
    else if (!name) router.back();
  };

  // The picker cannot open while the screen is still coming up.
  const asked = useRef(false);
  const chooseNow = useRef(choose);
  chooseNow.current = choose;
  useEffect(
    () =>
      navigation.addListener("transitionEnd" as never, () => {
        if (asked.current) return;
        asked.current = true;
        void chooseNow.current();
      }),
    [navigation],
  );
  useAnnounce(upload.isPending && t("books:upload.reading"));

  if (staged && start) {
    return (
      <AddCard
        start={start}
        file={staged}
        locationId={locationId}
        onSend={(next) => {
          sent.current = next;
        }}
        onNotRight={
          "candidate" in start ? () => setStart(undefined) : undefined
        }
      />
    );
  }
  return (
    <Waiting>
      {staged ? (
        <Identify file={staged} onStart={setStart} />
      ) : upload.isPending ? (
        <Sending name={name} share={share} />
      ) : (
        <>
          <UploadError
            error={upload.error}
            onOpenBook={(bookId) => {
              router.dismissAll();
              openBook(rootPath.library, bookId);
            }}
          />
          <SecondaryButton
            label={t("books:upload.chooseFile")}
            onPress={() => void choose()}
          />
          <Text style={rows.muted}>{t("books:upload.hint")}</Text>
        </>
      )}
    </Waiting>
  );
}

function Sending({ name, share }: { name: string; share: number }) {
  const themedRow = useThemed(themedStyles);
  const { t } = useTranslation("books");
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={name}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(share * 100) }}
      style={themedRow.row}
    >
      <View style={[themedRow.filled, { width: `${share * 100}%` }]} />
      <Text style={themedRow.name}>{name}</Text>
      <Text style={themedRow.muted}>{t("upload.reading")}</Text>
    </View>
  );
}

/** For a file that does not say which book it is: found, or typed by hand. */
function Identify({
  file,
  onStart,
}: {
  file: Staged;
  onStart: (start: Start) => void;
}) {
  const themedRow = useThemed(themedStyles);
  const { t } = useTranslation("books");
  const errorMessage = useErrorMessage();
  const [query, setQuery] = useState(file.candidate?.title ?? "");
  const search = useMutation({
    mutationFn: async (value: string): Promise<Candidate[]> => {
      const asked = parseBookQuery(value);
      if (!asked) return [];
      return asked.kind === "isbn"
        ? [await lookupIsbn(asked.isbn13)]
        : searchCatalogues(asked.text);
    },
  });
  const byHand = byHandFrom(file.candidate);
  return (
    <>
      <Text style={themedRow.name}>{t("upload.identify")}</Text>
      <Field
        label={t("add.field")}
        value={query}
        onChangeText={setQuery}
        maxLength={200}
        returnKeyType="search"
        autoCorrect={false}
        onSubmitEditing={(event) => search.mutate(event.nativeEvent.text)}
      />
      <SecondaryButton
        label={t("lookup.search")}
        busy={search.isPending}
        onPress={() => search.mutate(query)}
      />
      <RefusalText message={search.error ? errorMessage(search.error) : null} />
      {search.data?.length === 0 && (
        <Text style={themedRow.muted}>{t("lookup.noResults")}</Text>
      )}
      {search.data?.map((candidate, index) => (
        <FileResult
          // Replaced as a whole, and nothing else tells two results apart.
          // biome-ignore lint/suspicious/noArrayIndexKey: see above
          key={index}
          candidate={candidate}
          onPress={() => onStart({ candidate })}
        />
      ))}
      <TextButton
        label={t("lookup.enterByHand")}
        onPress={() => onStart({ byHand })}
      />
    </>
  );
}

/** A result, told apart from others by what its edition states. */
function FileResult({
  candidate,
  onPress,
}: {
  candidate: Candidate;
  onPress: () => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("books");
  const format = useFormat();
  const edition = [
    candidate.publisher,
    candidate.format && t(`copies.formats.${candidate.format}`),
    candidate.language && format.language(candidate.language),
  ].filter(Boolean);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={styles.result}
    >
      <BookCover
        id={candidate.isbn13 ?? candidate.title}
        title={candidate.title}
        authors={candidate.authors}
        thumbnailUrl={null}
        previewUrl={candidate.coverPreviewUrl}
        size="spine"
        width={44}
      />
      <View style={styles.resultText}>
        <Text style={styles.name}>{candidate.title}</Text>
        <Text style={styles.muted}>
          {[candidate.authors.join(", "), candidate.publishedYear]
            .filter(Boolean)
            .join(", ")}
        </Text>
        {edition.length > 0 && (
          <Text style={styles.muted}>{edition.join(", ")}</Text>
        )}
        {isInLibrary(candidate) && (
          <Text style={styles.name}>{t("add.inYourLibrary")}</Text>
        )}
      </View>
    </Pressable>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    row: {
      minHeight: 54,
      padding: 12,
      borderRadius: 10,
      overflow: "hidden",
      backgroundColor: colors.raised,
      justifyContent: "center",
    },
    filled: {
      position: "absolute",
      top: 0,
      bottom: 0,
      left: 0,
      opacity: 0.25,
      backgroundColor: colors.accent,
    },
    name: { fontSize: 15, lineHeight: 20, color: colors.ink },
    muted: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
    resultText: { flex: 1 },
    result: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minHeight: 84,
      paddingVertical: 8,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
  }),
);

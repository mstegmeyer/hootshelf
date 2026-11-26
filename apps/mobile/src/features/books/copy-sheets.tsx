import { useMutation } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { getBook } from "../../data/library.ts";
import { listLocations } from "../../data/locations.ts";
import { useLocalData } from "../../use-local-data.ts";
import { Field, PrimaryButton } from "../connect/form-controls.tsx";
import { formatPath } from "../locations/path.ts";
import { callServer, useErrorMessage } from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { ChoiceRow } from "../shell/choice-row.tsx";
import { RefusalText, SheetContent } from "../shell/sheet.tsx";
import { refresh, useServerReachable } from "../sync/refresh.ts";
import { type CopyFormat, FormatRow } from "./ownership.tsx";

function LocationRow({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const { t } = useTranslation("books");
  const locations = useLocalData(listLocations);
  return (
    <ChoiceRow
      label={t("copies.location")}
      value={value}
      choices={[
        { value: null, label: t("copies.noLocation") },
        ...locations.map((node) => ({
          value: node.id,
          label: formatPath(node.path),
        })),
      ]}
      onChange={onChange}
    />
  );
}

/** A change to the book's copies that closes the sheet once the phone shows it. */
function useCopyChange(send: () => Promise<unknown>) {
  return useMutation({
    mutationFn: async () => {
      await send();
      await refresh();
    },
    onSuccess: () => router.back(),
  });
}

/** "Add a copy" with its place, format and note, as the web's dialog. */
export function AddCopySheet() {
  const { bookId } = useLocalSearchParams<{ bookId: string }>();
  const { t } = useTranslation("books");
  const errorMessage = useErrorMessage();
  const reachable = useServerReachable();
  const title = useLocalData((db) => getBook(db, bookId)?.title);
  const [locationId, setLocationId] = useState<string | null>(null);
  const [format, setFormat] = useState<CopyFormat | null>(null);
  const [note, setNote] = useState("");
  const add = useCopyChange(() =>
    callServer((api) =>
      api.books[":id"].copies.$post({
        param: { id: bookId },
        json: { locationId, format, note },
      }),
    ),
  );

  return (
    <SheetContent
      title={t("copies.addTitle")}
      subtitle={title}
      footer={
        <>
          <RefusalText message={add.error ? errorMessage(add.error) : null} />
          <PrimaryButton
            label={t("copies.addSubmit")}
            busy={add.isPending}
            disabled={!reachable}
            onPress={() => add.mutate()}
          />
          {!reachable && <NeedsServerHint />}
        </>
      }
    >
      <LocationRow value={locationId} onChange={setLocationId} />
      <FormatRow value={format} onChange={setFormat} />
      <Field
        label={t("copies.note")}
        value={note}
        onChangeText={setNote}
        maxLength={500}
      />
    </SheetContent>
  );
}

/** "Move this copy" to another place, as the web's dialog. */
export function MoveCopySheet() {
  const { bookId, copyId } = useLocalSearchParams<{
    bookId: string;
    copyId: string;
  }>();
  const { t } = useTranslation("books");
  const errorMessage = useErrorMessage();
  const reachable = useServerReachable();
  const book = useLocalData((db) => getBook(db, bookId));
  const copy = book?.copies.find((c) => c.id === copyId);
  const [locationId, setLocationId] = useState(copy?.location?.id ?? null);
  const move = useCopyChange(() =>
    callServer((api) =>
      api.books[":id"].copies[":copyId"].$patch({
        param: { id: bookId, copyId },
        json: { locationId },
      }),
    ),
  );

  return (
    <SheetContent
      title={t("copies.moveTitle")}
      subtitle={
        book
          ? `${book.title} · ${
              copy?.format
                ? t(`copies.formats.${copy.format}`)
                : t("copies.copy")
            }`
          : undefined
      }
      footer={
        <>
          <RefusalText message={move.error ? errorMessage(move.error) : null} />
          <PrimaryButton
            label={t("copies.save")}
            busy={move.isPending}
            disabled={!reachable}
            onPress={() => move.mutate()}
          />
          {!reachable && <NeedsServerHint />}
        </>
      }
    >
      <LocationRow value={locationId} onChange={setLocationId} />
    </SheetContent>
  );
}

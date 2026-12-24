import { excerpt, markPlace, maxMarkNote } from "@hootshelf/core";
import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
} from "../../components/ui/dialog";
import { TextareaField } from "../../components/ui/textarea-field";
import type { Mark } from "./marks";

function NoteForm({
  mark,
  onSave,
}: {
  mark: Mark;
  onSave: (note: string | null) => void;
}) {
  const { t } = useTranslation(["marks", "common"]);
  const [note, setNote] = useState(mark.note ?? "");
  const field = useRef<HTMLTextAreaElement>(null);
  // Writing goes on after the note there is, not before it.
  useLayoutEffect(() => {
    const end = field.current?.value.length ?? 0;
    field.current?.setSelectionRange(end, end);
  }, []);
  const place = mark.kind === "highlight" ? markPlace(mark) : null;
  return (
    <DialogContent
      title={t("note")}
      dirty={note !== (mark.note ?? "")}
      initialFocus={field}
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          onSave(note.trim() || null);
        }}
      >
        {place?.format === "epub" && (
          <blockquote className="max-h-32 shrink-0 overflow-y-auto border-control border-l-[3px] pl-3 font-serif text-ink-muted text-sm leading-5">
            {excerpt(place.text.highlight)}
          </blockquote>
        )}
        <TextareaField
          label={t("yourNote")}
          value={note}
          ref={field}
          maxLength={maxMarkNote}
          onChange={(event) => setNote(event.target.value)}
        />
        <DialogFooter>
          <Button type="submit">{t("common:form.save")}</Button>
          <DialogClose asChild>
            <Button variant="secondary">{t("common:form.cancel")}</Button>
          </DialogClose>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}

/** Writes the note of the mark given, or nothing without one. */
export function NoteDialog({
  mark,
  onClose,
  onSave,
}: {
  mark: Mark | null;
  onClose: () => void;
  onSave: (mark: Mark) => void;
}) {
  return (
    <Dialog open={mark !== null} onOpenChange={(open) => !open && onClose()}>
      {mark && (
        <NoteForm
          mark={mark}
          onSave={(note) => {
            onSave({ ...mark, note });
            onClose();
          }}
        />
      )}
    </Dialog>
  );
}

import { maxMarkNote } from "@hootshelf/core";
import { useState } from "react";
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
  return (
    <DialogContent title={t("note")} dirty={note !== (mark.note ?? "")}>
      <form
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          onSave(note.trim() || null);
        }}
      >
        <TextareaField
          label={t("yourNote")}
          value={note}
          maxLength={maxMarkNote}
          autoFocus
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

/** Writes the note of the bookmark given, or nothing without one. */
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

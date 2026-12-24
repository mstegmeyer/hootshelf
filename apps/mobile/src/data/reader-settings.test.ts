import { expect, test, vi } from "vitest";
import {
  defaultReaderSettings,
  readerSettings,
  saveReaderSettings,
} from "./reader-settings.ts";
import { setting } from "./schema.ts";
import { wipe } from "./sync.ts";
import { localCopy } from "./test/fixture.ts";
import { subscribe } from "./version.ts";

test("starts with the defaults", () => {
  expect(readerSettings(localCopy())).toEqual({
    textSize: 1,
    theme: "light",
    typeface: "book",
    lineSpacing: "book",
    margins: "book",
    highlightColour: "yellow",
  });
});
test("keeps what was chosen", () => {
  const db = localCopy();
  saveReaderSettings(db, { theme: "sepia" });
  saveReaderSettings(db, { textSize: 1.3 });
  saveReaderSettings(db, { lineSpacing: "widest" });
  saveReaderSettings(db, { margins: "narrow" });
  expect(readerSettings(db)).toEqual({
    textSize: 1.3,
    theme: "sepia",
    typeface: "book",
    lineSpacing: "widest",
    margins: "narrow",
    highlightColour: "yellow",
  });
});
test("rounds and limits the text size", () => {
  const db = localCopy();
  const sizeAfter = (textSize: number) => {
    saveReaderSettings(db, { textSize });
    return readerSettings(db).textSize;
  };
  expect([sizeAfter(1.26), sizeAfter(5), sizeAfter(0.1)]).toEqual([
    1.3, 2, 0.8,
  ]);
});
test("falls back per field on stored values it does not know", () => {
  const db = localCopy();
  db.insert(setting)
    .values({
      key: "reader",
      value:
        '{"textSize":"big","theme":"neon","typeface":"literata","lineSpacing":"double","margins":"wide"}',
    })
    .run();
  expect(readerSettings(db)).toEqual({
    textSize: 1,
    theme: "light",
    typeface: "literata",
    lineSpacing: "book",
    margins: "wide",
    highlightColour: "yellow",
  });
  db.update(setting).set({ value: "not json" }).run();
  expect(readerSettings(db)).toEqual(defaultReaderSettings);
});
test("tells subscribers", () => {
  const seen = vi.fn();
  const stop = subscribe(seen);
  saveReaderSettings(localCopy(), { typeface: "system" });
  stop();
  expect(seen).toHaveBeenCalled();
});
test("goes back to the defaults when signing out", () => {
  const db = localCopy();
  saveReaderSettings(db, { theme: "dark" });
  wipe(db);
  expect(readerSettings(db)).toEqual(defaultReaderSettings);
});

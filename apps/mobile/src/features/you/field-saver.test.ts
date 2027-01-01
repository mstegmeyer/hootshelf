import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createFieldSaver } from "./field-saver.ts";

/** A server that answers when it is told to. */
function setup({ isFinal = () => true }: { isFinal?: () => boolean } = {}) {
  let stored = "Mara";
  const sent: string[] = [];
  const answers: { resolve(): void; reject(error: Error): void }[] = [];
  const saver = createFieldSaver({
    stored: () => stored,
    send: (text) => {
      sent.push(text);
      return new Promise<void>((resolve, reject) => {
        answers.push({
          resolve: () => {
            stored = text;
            resolve();
          },
          reject,
        });
      });
    },
    isFinal,
  });
  const told = vi.fn();
  return {
    saver,
    sent,
    told,
    stored: () => stored,
    open: () => saver.open(told),
    async answer(error?: Error) {
      const next = answers.shift();
      if (error) next?.reject(error);
      else next?.resolve();
      await vi.advanceTimersByTimeAsync(0);
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

test("a changed text is saved once, and says so for a moment", async () => {
  const h = setup();
  h.open();
  h.saver.type("  Mara K ");
  expect(h.sent).toEqual([]);

  // Return, and the field is left with it.
  void h.saver.save();
  void h.saver.save();
  expect(h.sent).toEqual(["Mara K"]);
  expect(h.saver.view().phase).toBe("saving");

  await h.answer();
  expect(h.saver.view()).toMatchObject({ phase: "saved", typed: null });
  void h.saver.save();
  expect(h.sent).toHaveLength(1);

  await vi.advanceTimersByTimeAsync(1500);
  expect(h.saver.view().phase).toBe("idle");
});

test("a text that is as it was is not sent", () => {
  const h = setup();
  h.open();
  void h.saver.save();
  h.saver.type("Mara ");
  void h.saver.save();
  expect(h.sent).toEqual([]);
  expect(h.saver.view()).toMatchObject({ phase: "idle", typed: null });
});

test("an empty text stays with its reason and is never sent", () => {
  const h = setup();
  const close = h.open();
  h.saver.type("  ");
  void h.saver.save();
  expect(h.saver.view()).toMatchObject({ phase: "empty", typed: "  " });
  close();
  expect(h.sent).toEqual([]);
  expect(h.told).not.toHaveBeenCalled();
  expect(h.saver.view()).toMatchObject({ phase: "idle", typed: null });
});

test("a field cleared while a second text waits sends nothing more", async () => {
  const h = setup();
  const close = h.open();
  h.saver.type("Mar");
  void h.saver.save();
  h.saver.type("Mara K");
  void h.saver.save();
  h.saver.type("");
  void h.saver.save();
  await h.answer();
  expect(h.sent).toEqual(["Mar"]);
  expect(h.saver.view()).toMatchObject({ phase: "empty", typed: "" });
  close();
  expect(h.saver.view()).toMatchObject({ phase: "idle", typed: null });
});

test("closed with a cleared field while sending, the field is not left empty", async () => {
  const h = setup();
  const close = h.open();
  h.saver.type("Mar");
  void h.saver.save();
  h.saver.type("");
  close();
  expect(h.saver.view()).toMatchObject({ typed: null });
  await h.answer();
  expect(h.saver.view()).toMatchObject({ phase: "saved", typed: null });
});

test("a text that could not be sent counts as unsent", async () => {
  const h = setup();
  h.open();
  expect(h.saver.isUnsent()).toBe(false);
  h.saver.type("Mar");
  void h.saver.save();
  await h.answer(new Error("refused"));
  expect(h.saver.isUnsent()).toBe(true);
  h.saver.type("Mara K");
  void h.saver.save();
  await h.answer();
  expect(h.saver.isUnsent()).toBe(false);
});

test("a refusal is told once while the field is out of sight", async () => {
  const h = setup();
  const close = h.open();
  const lookAway = h.saver.look();
  h.saver.type("Mar");
  void h.saver.save();
  lookAway();
  const refused = new Error("refused");
  await h.answer(refused);
  expect(h.told).toHaveBeenCalledExactlyOnceWith(refused);
  expect(h.saver.view()).toMatchObject({ phase: "failed", typed: "Mar" });
  close();
  expect(h.told).toHaveBeenCalledOnce();
});

test("the last text typed wins, also when an earlier answer comes late", async () => {
  const h = setup();
  h.open();
  h.saver.type("Mar");
  void h.saver.save();
  h.saver.type("Mara Klein");
  void h.saver.save();
  // One after the other, or the server could get them in the wrong order.
  expect(h.sent).toEqual(["Mar"]);

  await h.answer();
  expect(h.sent).toEqual(["Mar", "Mara Klein"]);
  expect(h.saver.view()).toMatchObject({ typed: "Mara Klein" });
  await h.answer();
  expect(h.stored()).toBe("Mara Klein");
  expect(h.saver.view()).toMatchObject({ phase: "saved", typed: null });
});

test("an earlier answer leaves alone what is being typed", async () => {
  const h = setup();
  h.open();
  h.saver.type("Mar");
  void h.saver.save();
  h.saver.type("Mara K");
  await h.answer();
  expect(h.saver.view()).toMatchObject({ phase: "idle", typed: "Mara K" });
  expect(h.sent).toEqual(["Mar"]);
});

test("the old text is sent again when a change without an answer may have arrived", async () => {
  const h = setup({ isFinal: () => false });
  h.open();
  h.saver.type("Mar");
  void h.saver.save();
  await h.answer(new Error("no answer"));
  expect(h.saver.view()).toMatchObject({ phase: "failed", typed: "Mar" });

  h.saver.type("Mara");
  void h.saver.save();
  expect(h.sent).toEqual(["Mar", "Mara"]);
  await h.answer();
  expect(h.saver.view().phase).toBe("saved");
});

test("a refusal stays beside the field, and the same text is not sent again", async () => {
  const h = setup();
  h.open();
  h.saver.look();
  h.saver.type("Mar");
  void h.saver.save();
  const refused = new Error("demo_locked");
  await h.answer(refused);
  expect(h.saver.view()).toEqual({
    phase: "failed",
    typed: "Mar",
    error: refused,
  });
  expect(h.told).not.toHaveBeenCalled();

  void h.saver.save();
  expect(h.sent).toHaveLength(1);
  h.saver.type("Mara K");
  expect(h.saver.view().error).toBeNull();
  void h.saver.save();
  expect(h.sent).toHaveLength(2);
});

test("closing saves what was typed, and a refusal after it is told", async () => {
  const h = setup();
  const close = h.open();
  h.saver.type("Mar");
  close();
  expect(h.sent).toEqual(["Mar"]);
  expect(h.told).not.toHaveBeenCalled();

  const refused = new Error("refused");
  await h.answer(refused);
  expect(h.told).toHaveBeenCalledExactlyOnceWith(refused);
  expect(h.saver.view()).toMatchObject({ phase: "idle", typed: null });
});

test("closing with a refused text says that it was not saved", async () => {
  const h = setup();
  const close = h.open();
  h.saver.type("Mar");
  void h.saver.save();
  const refused = new Error("refused");
  await h.answer(refused);
  close();
  expect(h.sent).toHaveLength(1);
  expect(h.told).toHaveBeenCalledExactlyOnceWith(refused);
  expect(h.saver.view()).toMatchObject({ phase: "idle", typed: null });
});

test("opened again before the answer, the field has the text and shows its refusal", async () => {
  const h = setup();
  h.open()();
  h.saver.type("Mar");
  const close = h.open();
  close();
  h.open();
  h.saver.look();
  expect(h.saver.view()).toMatchObject({ phase: "saving", typed: "Mar" });
  await h.answer(new Error("refused"));
  expect(h.told).not.toHaveBeenCalled();
  expect(h.saver.view()).toMatchObject({ phase: "failed", typed: "Mar" });
});

test("nothing of it is left for the next person", async () => {
  const h = setup();
  const close = h.open();
  h.saver.type("Mar");
  void h.saver.save();
  h.saver.type("Mara K");
  void h.saver.save();
  h.saver.reset();
  close();
  await h.answer(new Error("signed out"));
  expect(h.sent).toEqual(["Mar"]);
  expect(h.told).not.toHaveBeenCalled();
  expect(h.saver.view()).toMatchObject({ phase: "idle", typed: null });
});

test("waiting for it ends with the last answer", async () => {
  const h = setup();
  h.open();
  await h.saver.save();
  h.saver.type("Mar");
  const ended = vi.fn();
  void h.saver.save().then(ended);
  await vi.advanceTimersByTimeAsync(0);
  expect(ended).not.toHaveBeenCalled();
  await h.answer(new Error("refused"));
  expect(ended).toHaveBeenCalled();
});

test("a field emptied while a text is sent still says its refusal", async () => {
  const h = setup();
  h.open();
  h.saver.look();
  h.saver.type("Taken");
  void h.saver.save();
  h.saver.type("");
  h.saver.discard();

  await h.answer(new Error("exists"));
  expect(h.saver.view()).toMatchObject({ phase: "failed", typed: "Taken" });
});

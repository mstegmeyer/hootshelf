import { expect, test, vi } from "vitest";
import { createNameAdder } from "./name-adder.ts";

/** A server that answers when it is told to. */
function setup() {
  const sent: string[] = [];
  const answers: { resolve(): void; reject(error: Error): void }[] = [];
  const adder = createNameAdder({
    send: (name) => {
      sent.push(name);
      return new Promise<void>((resolve, reject) => {
        answers.push({ resolve, reject });
      });
    },
    isFinal: () => true,
  });
  const told = vi.fn();
  return {
    adder,
    sent,
    told,
    open: () => adder.open(told),
    async answer(error?: Error) {
      const next = answers.shift();
      if (error) next?.reject(error);
      else next?.resolve();
      await new Promise((resolve) => setTimeout(resolve, 0));
    },
  };
}

test("a second name is added after the first, each once", async () => {
  const h = setup();
  h.open();
  h.adder.add("Sea");
  h.adder.add("Sea");
  h.adder.add("Sky");
  h.adder.add("Sky");
  expect(h.sent).toEqual(["Sea"]);

  await h.answer();
  expect(h.adder.view()).toMatchObject({ busy: true, added: { name: "Sea" } });
  expect(h.sent).toEqual(["Sea", "Sky"]);
  await h.answer();
  expect(h.adder.view()).toMatchObject({ busy: false, added: { name: "Sky" } });
});

test("a refused name does not hold back the next", async () => {
  const h = setup();
  h.open();
  h.adder.add("Sea");
  h.adder.add("Sky");
  const refusal = new Error("exists");
  await h.answer(refusal);
  expect(h.adder.view().refused).toEqual({ name: "Sea", error: refusal });
  expect(h.sent).toEqual(["Sea", "Sky"]);
  expect(h.told).not.toHaveBeenCalled();
});

test("a name left in the field is added on closing, and its refusal said", async () => {
  const h = setup();
  const close = h.open();
  close(" Sea ");
  expect(h.sent).toEqual(["Sea"]);

  const refusal = new Error("offline");
  await h.answer(refusal);
  expect(h.told).toHaveBeenCalledWith("Sea", refusal);
  expect(h.adder.view().refused).toBeNull();
});

test("a name already refused for good is not sent again on closing", async () => {
  const h = setup();
  const close = h.open();
  h.adder.add("Sea");
  await h.answer(new Error("exists"));
  close("Sea");
  expect(h.sent).toEqual(["Sea"]);
});

test("nothing of the person before is sent", async () => {
  const h = setup();
  h.open();
  h.adder.add("Sea");
  h.adder.add("Sky");
  h.adder.reset();
  await h.answer();
  expect(h.sent).toEqual(["Sea"]);
  expect(h.adder.view()).toMatchObject({ busy: false, added: null });
});

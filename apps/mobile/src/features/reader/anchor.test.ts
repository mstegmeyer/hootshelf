import { expect, test } from "vitest";
import { type Anchor, arrivedAt, relaidOut, startAnchor } from "./anchor.ts";

const at = (anchor: Anchor<string>, place: string, now: number) =>
  arrivedAt(anchor, place, now).anchor;

test("a place the reader turned to becomes the anchor and sends nowhere", () => {
  const first = arrivedAt(startAnchor<string>(), "p1", 10);
  expect(first).toEqual({
    anchor: { place: "p1", settlesAt: 0, owed: false },
    returnTo: null,
  });
  expect(at(first.anchor, "p2", 20).place).toBe("p2");
});

test("the first report after a relayout sends the engine back, the next ones do not", () => {
  const relaid = relaidOut(at(startAnchor<string>(), "p5", 10), 100);
  const first = arrivedAt(relaid, "p3", 150);
  expect(first.returnTo).toBe("p5");
  const back = arrivedAt(first.anchor, "p5", 200);
  expect(back.returnTo).toBeNull();
  expect(back.anchor.place).toBe("p5");
});

test("the way back may arrive later than the relayout's own moment", () => {
  const relaid = relaidOut(at(startAnchor<string>(), "p5", 10), 100);
  const first = arrivedAt(relaid, "p3", 900);
  const back = arrivedAt(first.anchor, "p4", 1700);
  expect(back.returnTo).toBeNull();
  expect(back.anchor.place).toBe("p5");
});

test("several changes in a row keep the place from before the first", () => {
  let anchor = relaidOut(at(startAnchor<string>(), "p5", 10), 100);
  anchor = at(anchor, "p3", 150);
  anchor = relaidOut(anchor, 600);
  const second = arrivedAt(anchor, "p4", 700);
  expect(second.returnTo).toBe("p5");
});

test("a turn after the relayout settled moves the anchor again", () => {
  const relaid = relaidOut(at(startAnchor<string>(), "p5", 10), 100);
  const turned = arrivedAt(relaid, "p6", 1100);
  expect(turned).toEqual({
    anchor: { place: "p6", settlesAt: 0, owed: false },
    returnTo: null,
  });
});

test("a relayout before any place is known sends nowhere", () => {
  const relaid = relaidOut(startAnchor<string>(), 100);
  expect(arrivedAt(relaid, "p1", 150).returnTo).toBeNull();
});

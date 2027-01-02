import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { pressedPoint, rememberPressed } from "./pressed";

type Box = { left: number; top: number; width: number; height: number };

const gone: Box = { left: 0, top: 0, width: 0, height: 0 };

/** An element at this place; `within` are the elements around it. */
function element(box: Box, within: Record<string, unknown> = {}) {
  const self = { getBoundingClientRect: () => box };
  return Object.assign(self, {
    closest: (selector: string) =>
      selector.startsWith("a, button") ? self : (within[selector] ?? null),
  }) as unknown as Element;
}

const focus = (focused: Element) =>
  vi.stubGlobal("document", { ...document, activeElement: focused });

beforeEach(() => {
  vi.useFakeTimers();
  const body = element({ left: 0, top: 0, width: 1280, height: 720 });
  vi.stubGlobal("document", { body, activeElement: body });
  vi.stubGlobal("innerWidth", 1280);
  vi.stubGlobal("innerHeight", 720);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("is the middle of what was pressed", () => {
  rememberPressed(element({ left: 100, top: 20, width: 80, height: 40 }));
  expect(pressedPoint()).toEqual({ x: 140, y: 40 });
});

it("is nowhere a second later", () => {
  rememberPressed(element({ left: 100, top: 20, width: 80, height: 40 }));
  vi.advanceTimersByTime(999);
  expect(pressedPoint()).not.toBeNull();
  vi.advanceTimersByTime(1);
  expect(pressedPoint()).toBeNull();
});

it("is nowhere when the page was pressed beside its buttons", () => {
  rememberPressed(element({ left: 100, top: 20, width: 80, height: 40 }));
  rememberPressed({ closest: () => null } as unknown as Element);
  expect(pressedPoint()).toBeNull();
});

it.each([
  ["gone", gone],
  ["scrolled away", { left: 100, top: -90, width: 80, height: 40 }],
])("is the focused element when what was pressed is %s", (_, box) => {
  rememberPressed(element(box));
  expect(pressedPoint()).toBeNull();
  focus(element({ left: 600, top: 300, width: 20, height: 20 }));
  expect(pressedPoint()).toEqual({ x: 610, y: 310 });
});

it("is the button of the menu whose row was pressed", () => {
  const button = element({ left: 1000, top: 100, width: 40, height: 40 });
  vi.stubGlobal("document", {
    ...document,
    querySelector: (selector: string) =>
      selector === '[aria-controls="menu-1"]' ? button : null,
  });
  rememberPressed(
    element(
      { left: 900, top: 200, width: 200, height: 36 },
      {
        "[data-radix-popper-content-wrapper]": {
          firstElementChild: { id: "menu-1" },
        },
      },
    ),
  );
  expect(pressedPoint()).toEqual({ x: 1020, y: 120 });
});

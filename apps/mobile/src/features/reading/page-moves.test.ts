import { actionTimes } from "@hootshelf/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Move, Place } from "../../data/move-place.ts";
import { createMoves, type Drawn, lastStepAfter } from "./page-moves.ts";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const moveTo = (to: Place): Move => ({
  to,
  date: "2026-11-20",
  entryId: "entry",
  replaced: null,
});

/** A book of 300 pages at page 100, whose bar has a point for every page. */
function book(changed: Partial<Drawn> = {}) {
  const page = {
    save: vi.fn((to: Place, _last: Move | null) => ({ move: moveTo(to) })),
    finish: vi.fn((): string | null => null),
    undo: vi.fn(),
    openSheet: vi.fn(),
    isStillAt: vi.fn(() => true),
    tellGone: vi.fn((_move: Move, _takeBack: () => void) => {}),
    tellNotSaved: vi.fn(),
    tick: vi.fn(),
  };
  const drawn: Drawn = {
    reached: 100,
    inTime: false,
    edge: { total: 300, grain: 1 },
    pageCount: 300,
    barWidth: 300,
    beyondText: "The book has 300 pages",
    ...page,
    ...changed,
  };
  const moves = createMoves(drawn);
  const saved = () => page.save.mock.calls.map(([to]) => to);
  /** The next render, with what a save or another page has changed. */
  const draw = (next: Partial<Drawn>) => moves.drawn({ ...drawn, ...next });
  return { ...page, moves, saved, draw };
}

describe("dragging the bar", () => {
  it("shows the place under the finger and saves it on letting go", () => {
    const { moves, saved } = book();
    moves.grab();
    moves.drag(20);
    expect(moves.view()).toMatchObject({ moved: 120, held: true });
    expect(saved()).toEqual([]);
    moves.letGo(20);
    expect(saved()).toEqual([{ page: 120 }]);
    expect(moves.view()).toMatchObject({ moved: null, held: false });
  });

  it("saves where the finger let go, not where it was last drawn", () => {
    const { moves, saved } = book();
    moves.grab();
    moves.drag(20);
    moves.letGo(50);
    expect(saved()).toEqual([{ page: 150 }]);
  });

  it("saves a flick that let go before any move", () => {
    const { moves, saved } = book();
    moves.grab();
    moves.letGo(-30);
    expect(saved()).toEqual([{ page: 70 }]);
  });

  it("saves nothing back at the start or when the system took the touch", () => {
    const { moves, saved } = book();
    moves.grab();
    moves.drag(20);
    moves.letGo(0);
    moves.grab();
    moves.drag(20);
    moves.cancel();
    expect(moves.view()).toMatchObject({ moved: null, held: false });
    expect(saved()).toEqual([]);
  });

  it("goes by the minute in an audiobook", () => {
    const { moves, saved } = book({
      inTime: true,
      reached: 0,
      edge: { total: 600_000, grain: 60_000 },
    });
    moves.grab();
    moves.letGo(62);
    expect(saved()).toEqual([{ time: 120_000 }]);
  });

  it("is felt with every fortieth of the bar", () => {
    const { moves, tick } = book();
    moves.grab();
    for (const dx of [3, 7, 8, 9, 16]) moves.drag(dx);
    expect(tick).toHaveBeenCalledTimes(2);
  });

  it("closes the field, whose number is not saved then", () => {
    const { moves, saved } = book();
    moves.open();
    moves.type("250");
    moves.grab();
    expect(moves.view().typed).toBeNull();
    // The field tells that it lost the focus as it goes away.
    moves.settle();
    expect(moves.view().held).toBe(true);
    moves.letGo(20);
    expect(saved()).toEqual([{ page: 120 }]);
  });
});

describe("a screen reader's steps", () => {
  it("are saved as one a while after the last", () => {
    const { moves, saved } = book();
    expect(moves.step("ArrowRight")).toBe(101);
    vi.advanceTimersByTime(lastStepAfter - 1);
    expect(moves.step("ArrowRight")).toBe(102);
    vi.advanceTimersByTime(lastStepAfter - 1);
    expect(saved()).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(saved()).toEqual([{ page: 102 }]);
  });

  it("close the field, whose number is not saved then", () => {
    const { moves, saved } = book();
    moves.open();
    moves.type("250");
    moves.step("ArrowLeft");
    expect(moves.view().typed).toBeNull();
    vi.advanceTimersByTime(lastStepAfter);
    expect(saved()).toEqual([{ page: 99 }]);
  });

  it("go into the field that is opened before they are saved", () => {
    const { moves, saved } = book();
    moves.step("ArrowRight");
    moves.open();
    vi.advanceTimersByTime(lastStepAfter);
    expect(saved()).toEqual([]);
    expect(moves.view().typed).toBe("101");
    moves.settle();
    expect(saved()).toEqual([{ page: 101 }]);
  });
});

describe("typing the page", () => {
  it("saves digits once when the field is left", () => {
    const { moves, saved } = book();
    moves.open();
    expect(moves.view().typed).toBe("100");
    moves.type("1 50.");
    moves.settle();
    moves.settle();
    expect(saved()).toEqual([{ page: 150 }]);
    expect(moves.view().typed).toBeNull();
  });

  it("saves nothing for the same page, an empty field or a closed one", () => {
    const { moves, saved } = book();
    for (const typed of ["100", ""]) {
      moves.open();
      moves.type(typed);
      moves.settle();
    }
    moves.open();
    moves.type("150");
    moves.close();
    moves.settle();
    expect(saved()).toEqual([]);
  });

  it("finishes the book with its last page", () => {
    const { moves, saved, finish } = book();
    moves.open();
    moves.type("300");
    moves.settle();
    expect(finish).toHaveBeenCalledOnce();
    expect(saved()).toEqual([]);
    expect(moves.view().problem).toBeNull();
  });
});

describe("why a place was not saved", () => {
  const beyond = () => {
    const opened = book();
    opened.moves.open();
    opened.moves.type("412");
    opened.moves.settle();
    expect(opened.moves.view().problem).toBe("The book has 300 pages");
    return opened;
  };

  it("stays while the place does", () => {
    const { moves, draw } = beyond();
    draw({ barWidth: 280 });
    expect(moves.view().problem).toBe("The book has 300 pages");
  });

  it("goes when the place changes", () => {
    const { moves, draw } = beyond();
    draw({ reached: 120 });
    expect(moves.view().problem).toBeNull();
  });

  it.each([
    ["the field is opened", "open"],
    ["the bar is grabbed", "grab"],
  ] as const)("goes when %s again", (_, again) => {
    const { moves } = beyond();
    moves[again]();
    expect(moves.view().problem).toBeNull();
  });

  it("is the phone's refusal, if it refused", () => {
    const { moves } = book({
      save: () => ({ refused: "Not reading" }),
      finish: () => "Finished already",
    });
    moves.grab();
    moves.letGo(20);
    expect(moves.view()).toMatchObject({
      problem: "Not reading",
      lastMove: null,
    });
    moves.open();
    moves.type("300");
    moves.settle();
    expect(moves.view().problem).toBe("Finished already");
  });
});

describe("the sheet", () => {
  it("opens with a place below another entry, and nothing is saved", () => {
    const { moves, openSheet } = book({ save: () => null });
    moves.grab();
    moves.letGo(20);
    expect(openSheet).toHaveBeenCalledExactlyOnceWith({ page: 120 });
    expect(moves.view().lastMove).toBeNull();
  });

  it("takes over from the pencil what is typed or stepped but not saved", () => {
    const { moves, saved, openSheet } = book();
    moves.open();
    moves.type("150");
    moves.toSheet();
    moves.step("ArrowRight");
    moves.toSheet();
    vi.advanceTimersByTime(lastStepAfter);
    expect(openSheet.mock.calls).toEqual([[{ page: 150 }], [{ page: 101 }]]);
    expect(saved()).toEqual([]);
    expect(moves.view()).toMatchObject({ typed: null, moved: null });
  });

  it("starts from the place reached when there is nothing else", () => {
    const { moves, openSheet } = book();
    moves.toSheet();
    for (const typed of ["", "100"]) {
      moves.open();
      moves.type(typed);
      moves.toSheet();
    }
    expect(openSheet.mock.calls).toEqual([
      [undefined],
      [undefined],
      [undefined],
    ]);
  });
});

describe("Undo", () => {
  const moved = () => {
    const opened = book();
    opened.moves.grab();
    opened.moves.letGo(20);
    return opened;
  };
  const last = moveTo({ page: 120 });

  it("is on offer for a while and takes the move back", () => {
    const { moves, undo } = moved();
    vi.advanceTimersByTime(actionTimes.undo - 1);
    expect(moves.view().lastMove).toEqual(last);
    moves.undo();
    moves.undo();
    expect(undo).toHaveBeenCalledExactlyOnceWith(last);
    expect(moves.view().lastMove).toBeNull();
  });

  it("ends by itself", () => {
    const { moves } = moved();
    vi.advanceTimersByTime(actionTimes.undo);
    expect(moves.view().lastMove).toBeNull();
  });

  it("waits while the place is moved again, which knows the move before", () => {
    const { moves, save } = moved();
    vi.advanceTimersByTime(actionTimes.undo - 1);
    moves.grab();
    vi.advanceTimersByTime(actionTimes.undo);
    moves.letGo(50);
    expect(save).toHaveBeenLastCalledWith({ page: 150 }, last);
  });
});

describe("another page in front", () => {
  it("gets the message with Undo, once", () => {
    const { moves, tellGone } = book();
    const blur = moves.focus();
    moves.grab();
    moves.letGo(20);
    blur();
    expect(moves.view().lastMove).toBeNull();
    moves.leave();
    expect(tellGone.mock.calls.map(([move]) => move)).toEqual([
      moveTo({ page: 120 }),
    ]);
  });

  it("saves what is typed or stepped first", () => {
    const { moves, saved, tellGone } = book();
    moves.open();
    moves.type("150");
    moves.focus()();
    moves.step("ArrowRight");
    moves.focus()();
    expect(saved()).toEqual([{ page: 150 }, { page: 101 }]);
    expect(tellGone).toHaveBeenCalledTimes(2);
  });

  it("is not the sheet, which opens over the page", () => {
    const { moves, tellGone } = book();
    const blur = moves.focus();
    moves.grab();
    moves.letGo(20);
    moves.toSheet();
    blur();
    expect(tellGone).not.toHaveBeenCalled();
    expect(moves.view().lastMove).not.toBeNull();

    moves.focus()();
    expect(tellGone).toHaveBeenCalledOnce();
  });

  it("takes the move back only while the book is still there", () => {
    const { moves, undo, tellGone, isStillAt } = book();
    moves.grab();
    moves.letGo(20);
    moves.leave();
    const takeBack = tellGone.mock.calls[0]?.[1];
    // A page turned since has raised the same entry, which Undo would remove.
    isStillAt.mockReturnValue(false);
    takeBack?.();
    expect(undo).not.toHaveBeenCalled();
    isStillAt.mockReturnValue(true);
    takeBack?.();
    expect(undo).toHaveBeenCalledExactlyOnceWith(moveTo({ page: 120 }));
  });

  it("is told of a place below another entry, and gets no sheet", () => {
    const { moves, openSheet, tellNotSaved } = book({ save: () => null });
    moves.open();
    moves.type("50");
    moves.leave();
    moves.step("ArrowRight");
    moves.leave();
    expect(openSheet).not.toHaveBeenCalled();
    expect(tellNotSaved.mock.calls).toEqual([[{ page: 50 }], [{ page: 101 }]]);
  });

  it("hears of that place rather than of the move before it", () => {
    const { moves, save, tellGone, tellNotSaved } = book();
    moves.grab();
    moves.letGo(20);
    save.mockReturnValue(null as never);
    moves.open();
    moves.type("50");
    moves.leave();
    expect(tellNotSaved).toHaveBeenCalledOnce();
    expect(tellGone).not.toHaveBeenCalled();
    expect(moves.view().lastMove).toBeNull();
  });

  it("gets no message when the book has moved on since", () => {
    const { moves, tellGone } = book({ isStillAt: () => false });
    moves.grab();
    moves.letGo(20);
    moves.leave();
    expect(tellGone).not.toHaveBeenCalled();
  });
});

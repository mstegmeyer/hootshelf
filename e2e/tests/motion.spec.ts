import type { Locator, Page } from "@playwright/test";
import { actionTimes } from "../../packages/core/src/action.ts";
import { createBook, createLocation } from "../catalogue.ts";
import { december, expect, setupAdmin, stopClock, test } from "../fixtures.ts";
import { finishBook, holdEdge, setStatus } from "../reading.ts";
import { dismissToast, toasts } from "../toast.ts";

test.use({ reducedMotion: "no-preference" });

/** `name` is the animation's, or "rotate of svg" for a transition. */
type Motion = { name: string; changes: string[]; ms: number; delay: number };

/** The time of a fade, in milliseconds. */
const quick = 160;

const placeOrSize =
  /^(transform|translate|scale|rotate|offset.*|(min|max)?-?(width|height)|top|right|bottom|left|inset.*|margin.*)$/i;

const isRing = ({ name }: Motion) => name.startsWith("ring-");
const moves = ({ changes }: Motion) =>
  changes.some((property) => placeOrSize.test(property));

/** What leaves is gone in the time of a fade, also when it moves. */
const leaves = ({ name }: Motion) => name.endsWith("-out");

/** The mark on a new place, which first stays for a while. */
const mark = { ms: quick, delay: actionTimes.done };

/** Nothing else starts late, apart from what comes with the ring of a button. */
const startsLate = ({ name, delay }: Motion) =>
  delay !== 0 && delay !== actionTimes.spinner && name !== "added";

/** The last time and delay of each, by name. */
const byName = (seen: Motion[]) =>
  Object.fromEntries(seen.map(({ name, ms, delay }) => [name, { ms, delay }]));

/** Notes every animation and transition that runs on the page from now on. */
async function watchMotion(page: Page) {
  const seen: Motion[] = [];
  await page.exposeFunction("noteMotion", (motion: Motion) => {
    seen.push(motion);
  });
  await page.addInitScript(() => {
    const noted = new WeakSet<Animation>();
    // Not what it takes: a transition that turns round on its way, as when a
    // button is let go at once, goes back in the time it had been under way.
    const timeGiven = (target: Element, property: string) => {
      const style = getComputedStyle(target);
      const at = style.transitionProperty.split(", ").indexOf(property);
      const times = style.transitionDuration.split(", ");
      return (
        Number.parseFloat(times[Math.max(at, 0) % times.length] ?? "") * 1000
      );
    };
    const look = () => {
      for (const animation of document.getAnimations()) {
        if (noted.has(animation) || animation.playState !== "running") continue;
        noted.add(animation);
        const effect = animation.effect as KeyframeEffect;
        const target = effect.target;
        const timing = effect.getComputedTiming();
        const about = ["offset", "computedOffset", "easing", "composite"];
        (
          window as unknown as { noteMotion: (motion: Motion) => void }
        ).noteMotion({
          name:
            animation instanceof CSSTransition
              ? `${animation.transitionProperty} of ${target?.closest("[role]")?.role ?? target?.localName}`
              : (animation as CSSAnimation).animationName,
          changes: effect
            .getKeyframes()
            .flatMap((frame) => Object.keys(frame))
            .filter((key) => !about.includes(key)),
          ms:
            animation instanceof CSSTransition && target
              ? timeGiven(target, animation.transitionProperty)
              : Number(timing.duration),
          delay: Number(timing.delay),
        });
      }
      requestAnimationFrame(look);
    };
    look();
  });
  return seen;
}

/**
 * Until then a step may leave the page before its motion was seen. The ring of
 * an undo does not count: what it belongs to goes when it has run out.
 */
const standsStill = (page: Page) =>
  page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (animation) =>
          animation.playState !== "running" ||
          (animation as CSSAnimation).animationName === "ring-drain",
      ),
  );

/** Goes through windows, a message, a bar, a switch, a chevron and a mark. */
async function useTheApp(page: Page, isMobile: boolean) {
  await stopClock(page, december);
  await setupAdmin(page);
  const book = await createBook(page, { title: "Stoner", copy: {} });
  await finishBook(page.request, book.id, "2026-12-01");

  await page.goto("/statistics");
  const goal = page.getByRole("region", { name: "Reading goal" });
  const dialog = page.getByRole("dialog", { name: "Reading goal for 2026" });
  await goal.getByRole("button", { name: "Set goal" }).click();
  await dialog.getByLabel("Books").fill("10");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(goal).toContainText("1 of 10 books");
  await expect(toasts(page)).toContainText("Reading goal saved.");
  await goal.getByRole("button", { name: "Edit goal" }).click();
  await dialog.getByLabel("Books").fill("2");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(goal).toContainText("1 of 2 books");
  await standsStill(page);

  await page.goto("/settings/listening");
  await page.getByRole("switch").first().click();
  await standsStill(page);

  if (isMobile) {
    await page.goto("/loans");
    await page.getByRole("button", { name: "Returned loans" }).click();
    await standsStill(page);
  }

  await page.goto("/locations");
  await page.getByRole("button", { name: "Add location" }).click();
  const place = page.getByRole("dialog", { name: "Add a location" });
  await place.getByLabel("Name").fill("Attic");
  await place.getByRole("button", { name: "Add" }).click();
  await expect(
    page.getByRole("button", { name: "More for Attic" }),
  ).toBeVisible();
  await standsStill(page);
}

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce", fadesOut: true });

  test("nothing moves or grows, and fades are short", async ({
    page,
    isMobile,
  }) => {
    const seen = await watchMotion(page);
    await useTheApp(page, isMobile);

    const others = seen.filter((motion) => !isRing(motion));
    expect(others.filter(({ ms }) => ms > quick)).toEqual([]);
    expect(others.filter((motion) => moves(motion) && motion.ms > 1)).toEqual(
      [],
    );
    expect(others.filter(startsLate)).toEqual([]);
    // What moves may be over before anybody can look; its fades are not.
    expect(byName(others)).toMatchObject({
      "fade-in": { ms: quick, delay: 0 },
      "fade-out": { ms: quick, delay: 0 },
      "background-color of switch": { ms: quick, delay: 0 },
      added: mark,
    });
  });

  test("the ring of a button at work keeps turning", async ({ page }) => {
    await setupAdmin(page);
    const seen = await watchMotion(page);
    await page.goto("/locations");
    const answer = Promise.withResolvers<void>();
    await page.route("**/api/v1/locations", async (route) => {
      if (route.request().method() === "POST") await answer.promise;
      await route.continue();
    });
    await page.getByRole("button", { name: "Add location" }).click();
    const place = page.getByRole("dialog", { name: "Add a location" });
    await place.getByLabel("Name").fill("Attic");
    await place.getByRole("button", { name: "Add" }).click();
    await expect
      .poll(() => seen.filter(isRing).map(({ name, ms }) => [name, ms]))
      .toContainEqual(["ring-turn", 900]);
    answer.resolve();
    await expect(place).toBeHidden();
  });
});

test("everything moves by the same few times", async ({ page, isMobile }) => {
  const seen = await watchMotion(page);
  await useTheApp(page, isMobile);

  const others = seen.filter((motion) => !isRing(motion));
  expect(byName(others)).toMatchObject({
    "toast-in": { ms: 600, delay: 0 },
    [isMobile ? "sheet-in" : "window-in"]: { ms: 520, delay: 0 },
    [isMobile ? "sheet-out" : "window-out"]: { ms: quick, delay: 0 },
    "fade-in": { ms: quick, delay: 0 },
    "width of div": { ms: 520, delay: 0 },
    "translate of switch": { ms: 370, delay: 0 },
    "background-color of switch": { ms: quick, delay: 0 },
    added: mark,
    ...(isMobile && { "rotate of svg": { ms: 370, delay: 0 } }),
  });
  expect(others.filter(startsLate)).toEqual([]);
  const springs = [370, 520, 600];
  expect(
    others.filter((motion) =>
      moves(motion) && !leaves(motion)
        ? !springs.includes(motion.ms)
        : motion.ms !== quick,
    ),
  ).toEqual([]);
});

test("the bar of a page reached moves by the same few times", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Dune",
    pageCount: 300,
    copy: {},
  });
  await setStatus(page.request, book.id, "reading");
  const seen = await watchMotion(page);
  await page.goto(`/books/${book.id}`);
  const bar = page.getByRole("slider");
  await holdEdge(bar, 0.3);
  await standsStill(page);
  expect(byName(seen)).toMatchObject({
    pop: { ms: 600, delay: 0 },
    "height of slider": { ms: 370, delay: 0 },
  });
  await page.mouse.up();
  await standsStill(page);

  await page.getByRole("button", { name: /^I am on page/ }).click();
  await page.keyboard.type("30");
  await page.keyboard.press("Enter");
  await expect(bar).toHaveAttribute("aria-valuenow", "30");
  await standsStill(page);
  expect(byName(seen)).toMatchObject({
    "width of slider": { ms: 520, delay: 0 },
    "left of slider": { ms: 520, delay: 0 },
  });
});

/** Stops the next animation of this name `at` ms after its start. */
const holdAt = (page: Page, name: string, at: number) =>
  page.evaluate(
    ([name, at]) =>
      new Promise<void>((resolve) => {
        const look = () => {
          const animation = document
            .getAnimations()
            .find(
              (animation) =>
                animation instanceof CSSAnimation &&
                animation.animationName === name,
            );
          if (!animation) return requestAnimationFrame(look);
          animation.pause();
          animation.currentTime = at;
          resolve();
        };
        look();
      }),
    [name, at] as const,
  );

/** Stops whatever leaves halfway from now on, so that it can be looked at. */
async function holdLeaving(page: Page) {
  await page.evaluate(() => {
    const look = () => {
      for (const animation of document.getAnimations()) {
        const { target } = animation.effect as KeyframeEffect;
        if (!target?.hasAttribute("data-leaving")) continue;
        animation.pause();
        animation.currentTime = 80;
      }
      requestAnimationFrame(look);
    };
    look();
  });
  return page.locator("[data-leaving]");
}

/** The middle of the element as it is drawn now. */
const middle = (locator: Locator) =>
  locator.evaluate((element) => {
    const { left, top, width, height } = element.getBoundingClientRect();
    return { x: left + width / 2, y: top + height / 2 };
  });

const middleOfScreen = (page: Page) =>
  page.evaluate(() => ({ x: innerWidth / 2, y: innerHeight / 2 }));

/**
 * The point that stays where it is while a window in the middle of the screen
 * grows from 0.92 of its size: what the window comes out of.
 */
async function growsFrom(page: Page, window: Locator) {
  const now = await middle(window);
  const end = await middleOfScreen(page);
  const point = (now: number, end: number) => (now - 0.92 * end) / 0.08;
  return { x: point(now.x, end.x), y: point(now.y, end.y) };
}

async function expectSamePlace(
  actual: { x: number; y: number },
  expected: { x: number; y: number },
) {
  const off = { x: actual.x - expected.x, y: actual.y - expected.y };
  expect(Math.hypot(off.x, off.y), JSON.stringify(off)).toBeLessThan(3);
}

const addBook = (page: Page) =>
  page.getByRole("link", { name: "Add book", exact: true });
const addBookWindow = (page: Page) =>
  page.getByRole("dialog", { name: "Add a book" });
const setGoal = (page: Page) => page.getByRole("button", { name: "Set goal" });
const goalWindow = (page: Page) =>
  page.getByRole("dialog", { name: /^Reading goal for/ });

test("a window grows out of its button to the middle of the screen", async ({
  page,
  isMobile,
}) => {
  await setupAdmin(page);
  await page.goto("/library");
  const button = await middle(addBook(page));
  const held = holdAt(page, "window-in", 0);
  await addBook(page).click();
  await held;
  const window = addBookWindow(page);
  await expectSamePlace(await growsFrom(page, window), button);

  // Contents that arrive while it grows do not make it jump.
  if (!isMobile) {
    await window.evaluate((element) => {
      element.style.height = "300px";
    });
    await expectSamePlace(await growsFrom(page, window), button);
  }

  await page.evaluate(() => {
    for (const animation of document.getAnimations()) animation.play();
  });
  await standsStill(page);
  await expectSamePlace(await middle(window), await middleOfScreen(page));
  expect(
    await window.evaluate((element) => {
      const { scale, transform, willChange } = getComputedStyle(element);
      return { scale, transform, willChange };
    }),
  ).toEqual({ scale: "none", transform: "none", willChange: "auto" });
});

test("a window that opens by itself grows from its middle", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.addInitScript(() => {
    const look = () => {
      const animation = document
        .getAnimations()
        .find(
          (animation) =>
            (animation as CSSAnimation).animationName === "window-in",
        );
      if (!animation) return requestAnimationFrame(look);
      animation.pause();
      animation.currentTime = 0;
    };
    look();
  });
  await page.goto("/library?add=true");
  const window = addBookWindow(page);
  await expect(window).toHaveCSS("scale", "0.92");
  await expectSamePlace(
    await growsFrom(page, window),
    await middleOfScreen(page),
  );
});

for (const how of ["mouse", "keyboard"]) {
  test(`a window from a menu grows out of the menu's button, by ${how}`, async ({
    page,
  }) => {
    await setupAdmin(page);
    await createLocation(page, "Attic");
    await page.goto("/locations");
    const menu = page.getByRole("button", { name: "More for Attic" });
    const edit = page.getByRole("menuitem", { name: "Rename or move" });
    const button = await middle(menu);
    const held = holdAt(page, "window-in", 0);
    if (how === "mouse") {
      await menu.click();
      await edit.click();
    } else {
      await menu.press("Enter");
      await edit.press("Enter");
    }
    await held;
    await expectSamePlace(
      await growsFrom(page, page.getByRole("dialog", { name: "Edit Attic" })),
      button,
    );
  });
}

test("on a phone a sheet comes from below and goes back there", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "wider windows are in the middle");
  await setupAdmin(page);
  await page.goto("/statistics");
  const top = (locator: Locator) =>
    locator.evaluate((element) => element.getBoundingClientRect().top);
  const height = await page.evaluate(() => innerHeight);
  const held = holdAt(page, "sheet-in", 0);
  await setGoal(page).click();
  await held;
  expect(await top(goalWindow(page))).toBeCloseTo(height, 0);
  await page.evaluate(() => {
    for (const animation of document.getAnimations()) animation.play();
  });
  await standsStill(page);
  const atRest = await top(goalWindow(page));
  expect(atRest).toBeLessThan(height - 100);
  await expect(goalWindow(page).getByLabel("Books")).toBeFocused();

  const leaving = await holdLeaving(page);
  await goalWindow(page).getByRole("button", { name: "Cancel" }).click();
  await expect(goalWindow(page)).toHaveCount(0);
  await expect.poll(() => top(leaving.last())).toBeGreaterThan(atRest + 50);
});

test("a window takes a click while it is still growing", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/statistics");
  const held = Promise.any([
    holdAt(page, "window-in", 50),
    holdAt(page, "sheet-in", 50),
  ]);
  await setGoal(page).click();
  await held;
  const { x, y } = await middle(
    goalWindow(page).getByRole("button", { name: "Close" }),
  );
  await page.mouse.click(x, y);
  await expect(goalWindow(page)).toHaveCount(0);
  await expect(setGoal(page)).toBeFocused();
});

test("while a window leaves, the page takes clicks, the focus and keys", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/statistics");
  await setGoal(page).click();
  await goalWindow(page).getByLabel("Books").fill("12");
  const leaving = await holdLeaving(page);

  await page.keyboard.press("Escape");
  // The dark over the page and the window itself, with what was typed.
  await expect(leaving).toHaveCount(2);
  await expect(leaving.last().locator("input").first()).toHaveValue("12");
  await expect(goalWindow(page)).toHaveCount(0);
  await expect(setGoal(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(goalWindow(page).getByLabel("Books")).toHaveValue("");

  await goalWindow(page).getByRole("button", { name: "Cancel" }).click();
  const { x, y } = await middle(leaving.last());
  expect(
    await page.evaluate(
      ([x, y]) =>
        Boolean(document.elementFromPoint(x, y)?.closest("[data-leaving]")),
      [x, y] as const,
    ),
  ).toBe(false);
  const link = await middle(page.getByRole("link", { name: "Library" }));
  await page.mouse.click(link.x, link.y);
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
});

test("a window leaves with what it showed last", async ({ page }) => {
  await setupAdmin(page);
  await createBook(page, { title: "Stoner", copy: {} });
  await page.goto("/loans");
  await page.getByRole("button", { name: "Lend a book" }).click();
  const window = page.getByRole("dialog", { name: "Lend a book" });
  await window.getByRole("searchbox").fill("Stoner");
  await window.getByRole("button", { name: /Stoner/ }).click();
  await expect(window.getByLabel("Note (optional)")).toBeVisible();
  const leaving = await holdLeaving(page);
  await page.keyboard.press("Escape");
  await expect(leaving.last()).toContainText("Note (optional)");
});

test("the question before input is lost leaves together with its window", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/library");
  await addBook(page).click();
  await addBookWindow(page).getByRole("searchbox").fill("978");
  await page.keyboard.press("Escape");
  const question = page.getByRole("dialog", {
    name: "Discard what you typed?",
  });
  await question.getByRole("button", { name: "Keep editing" }).click();
  await expect(page.locator("[data-leaving]")).toHaveCount(0);
  await expect(addBookWindow(page).getByRole("searchbox")).toHaveValue("978");

  await page.keyboard.press("Escape");
  await question.getByRole("button", { name: "Discard" }).click();
  await expect(addBookWindow(page)).toHaveCount(0);
  await expect(page.locator("[data-leaving]")).toHaveCount(0);
  await expect(addBook(page)).toBeFocused();
});

test("a message leaves under the one that follows", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/statistics");
  const saveGoal = async (button: string, books: string) => {
    await page.getByRole("button", { name: button }).click();
    await goalWindow(page).getByLabel("Books").fill(books);
    await goalWindow(page).getByRole("button", { name: "Save" }).click();
  };
  await saveGoal("Set goal", "10");
  const message = toasts(page).getByRole("listitem");
  await expect(message).toContainText("Reading goal saved.");
  await standsStill(page);
  const place = await middle(message);

  await holdLeaving(page);
  await saveGoal("Edit goal", "12");
  const old = toasts(page).locator("[data-leaving]");
  await expect(old).toHaveCount(1);
  await expectSamePlace(await middle(old), place);
  await expect(message).toHaveCount(1);
  await expect.poll(() => middle(message)).toEqual(place);
  const isOnTop = (element: Element, { x, y }: typeof place) =>
    element.contains(document.elementFromPoint(x, y));
  expect(await message.evaluate(isOnTop, place)).toBe(true);

  await dismissToast(page);
  await expect(message).toHaveCount(0);
  await expect(old).toHaveCount(2);
});

test("a message that leaves takes nothing back any more", async ({ page }) => {
  await setupAdmin(page);
  const { id } = await createBook(page, { title: "Dune", copy: {} });
  await setStatus(page.request, id, "reading");
  await page.goto(`/books/${id}`);
  await page.getByRole("button", { name: "Abandoned", exact: true }).click();
  const undo = toasts(page).getByRole("button", { name: "Undo" });
  await expect(undo).toBeVisible();
  await standsStill(page);
  const { x, y } = await middle(undo);
  const changes: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET") changes.push(request.url());
  });

  await holdLeaving(page);
  await dismissToast(page);
  await expect(toasts(page).locator("[data-leaving]")).toContainText("Undo");
  await page.mouse.click(x, y);
  await page.keyboard.press("Enter");
  await expect(toasts(page).locator("[data-leaving]")).toHaveCount(1);
  expect(changes).toEqual([]);
});

test("a message that is swiped goes on from where the finger left it", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/statistics");
  await setGoal(page).click();
  await goalWindow(page).getByLabel("Books").fill("10");
  await goalWindow(page).getByRole("button", { name: "Save" }).click();
  const message = toasts(page).getByRole("listitem");
  await expect(message).toBeVisible();
  await standsStill(page);
  const { x, y } = await middle(message);
  const swiped = holdAt(page, "toast-swipe-out", 0);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 30, { steps: 5 });
  await page.mouse.move(x, y + 60, { steps: 5 });
  await page.mouse.up();
  await swiped;
  await expectSamePlace(await middle(toasts(page).locator("[data-leaving]")), {
    x,
    y: y + 60,
  });
});

test("a message takes a click while it is still arriving", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/statistics");
  await page.getByRole("button", { name: "Set goal" }).click();
  const dialog = page.getByRole("dialog", { name: /^Reading goal for/ });
  await dialog.getByLabel("Books").fill("10");
  const stoppedOnItsWay = holdAt(page, "toast-in", 60);
  await dialog.getByRole("button", { name: "Save" }).click();
  await stoppedOnItsWay;
  const dismiss = toasts(page).getByRole("button", { name: "Dismiss" });
  await dismiss.click();
  await expect(dismiss).toBeHidden();
});

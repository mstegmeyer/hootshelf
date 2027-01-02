import type { Locator, Page } from "@playwright/test";
import { actionTimes } from "../../packages/core/src/action.ts";
import { createBook, importAudiobook } from "../catalogue.ts";
import {
  createMember,
  december,
  detail,
  expect,
  searchInAddress,
  setupAdmin,
  stopClock,
  test,
} from "../fixtures.ts";
import { pick } from "../pick.ts";
import { openPlayer } from "../player-view.ts";
import {
  finishBook,
  holdEdge,
  setStatus,
  statusButton,
  today,
} from "../reading.ts";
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
/**
 * Nothing else starts late, apart from what comes with the ring of a button and
 * the journal's books, which stand up one after the other.
 */
const startsLate = ({ name, delay }: Motion) =>
  delay !== 0 && delay !== actionTimes.spinner && name !== "stand";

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
async function useTheApp(page: Page) {
  await stopClock(page, december);
  await setupAdmin(page);
  const book = await createBook(page, { title: "Stoner", copy: {} });
  await finishBook(page.request, book.id, "2026-12-01");

  await page.goto("/journal");
  const goal = page.getByRole("region", { name: "Goals", exact: true });
  await setGoal(page).click();
  await goalWindow(page).getByRole("textbox", { name: "Books" }).fill("10");
  await goalWindow(page).getByRole("button", { name: "Save the goal" }).click();
  await expect(goal).toContainText("1 book, 9 to go");
  await goal.getByRole("button", { name: "Change" }).click();
  await goalWindow(page).getByRole("textbox", { name: "Books" }).fill("2");
  await goalWindow(page).getByRole("button", { name: "Save the goal" }).click();
  await expect(goal).toContainText("1 book, 1 to go");
  await standsStill(page);
  await goal.getByRole("button", { name: "Change" }).click();
  await goalWindow(page).getByRole("button", { name: "Remove goal" }).click();
  await expect(toasts(page).getByRole("listitem")).toBeVisible();
  await standsStill(page);

  await page.goto("/settings/listening");
  await page.getByRole("switch").first().click();
  await standsStill(page);

  await page.goto("/library?view=shelves");
  await page.getByRole("button", { name: "Add a place", exact: true }).click();
  await page.getByRole("textbox", { name: /^Name/ }).fill("Attic");
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("button", { name: "Rename Attic" }),
  ).toBeVisible();
  await standsStill(page);
}

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce", fadesOut: true });

  test("nothing moves or grows, and fades are short", async ({ page }) => {
    const seen = await watchMotion(page);
    await useTheApp(page);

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
    });
  });

  test("a page fades and its cover stays with it", async ({ page }) => {
    await setupAdmin(page);
    await createBook(page, { title: "Stoner", copy: {} });
    const { changes, errors } = await watchPages(page);
    await page.goto("/library");
    await bookLink(page, "Stoner").click();
    await expect(heading(page, "Details")).toBeVisible();
    await expect.poll(() => changes).toEqual([[pageFades]]);
    expect(errors).toEqual([]);
  });

  test("the ring of a button at work keeps turning", async ({ page }) => {
    await setupAdmin(page);
    const { id } = await createBook(page, { title: "Stoner", copy: {} });
    const seen = await watchMotion(page);
    await page.goto(`/books/${id}`);
    const answer = Promise.withResolvers<void>();
    await page.route("**/api/v1/books/*/copies", async (route) => {
      await answer.promise;
      await route.continue();
    });
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await page.getByRole("menuitem", { name: "Another copy" }).click();
    await pick(page, "Without a place");
    await expect
      .poll(() => seen.filter(isRing).map(({ name, ms }) => [name, ms]))
      .toContainEqual(["ring-turn", 900]);
    answer.resolve();
  });
});

test("everything moves by the same few times", async ({ page, isMobile }) => {
  const seen = await watchMotion(page);
  await useTheApp(page);

  const others = seen.filter((motion) => !isRing(motion));
  expect(byName(others)).toMatchObject({
    "toast-in": { ms: 600, delay: 0 },
    [isMobile ? "sheet-in" : "window-in"]: { ms: 520, delay: 0 },
    [isMobile ? "sheet-out" : "window-out"]: { ms: quick, delay: 0 },
    "fade-in": { ms: quick, delay: 0 },
    "width of span": { ms: 520, delay: 0 },
    "translate of switch": { ms: 370, delay: 0 },
    "background-color of switch": { ms: quick, delay: 0 },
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
  // A rule and not a look at each frame, which on a busy computer comes only
  // once the element has left.
  await page.evaluate(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(`[data-leaving] {
      animation-play-state: paused !important;
      animation-delay: -80ms !important;
    }`);
    document.adoptedStyleSheets.push(sheet);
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

const findButton = (page: Page) =>
  page.getByRole("button", { name: "Find or add" });
const findWindow = (page: Page) =>
  page.getByRole("dialog", { name: "Find or add" });
const setGoal = (page: Page) =>
  page.getByRole("button", { name: /^Set a goal for/ });
const goalWindow = (page: Page) =>
  page.getByRole("dialog", { name: /^Reading goal for/ });

test("a window grows out of its button to the middle of the screen", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "the window is a sheet there");
  await setupAdmin(page);
  await createBook(page, { title: "Emma", copy: {} });
  await page.goto("/journal");
  await setGoal(page).scrollIntoViewIfNeeded();
  const button = await middle(setGoal(page));
  const held = holdAt(page, "window-in", 0);
  await setGoal(page).click();
  await held;
  const window = goalWindow(page);
  await expectSamePlace(await growsFrom(page, window), button);

  // Contents that arrive while it grows do not make it jump.
  await window.evaluate((element) => {
    element.style.height = "300px";
  });
  await expectSamePlace(await growsFrom(page, window), button);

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

test("the window at the top grows out of its button as well", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "the window is a sheet there");
  await setupAdmin(page);
  await page.goto("/library");
  const button = await middle(findButton(page));
  const held = holdAt(page, "window-in", 0);
  await findButton(page).click();
  await held;
  const window = page.getByRole("dialog", { name: "Find or add" });
  const first = await middle(window);

  await page.evaluate(() => {
    for (const animation of document.getAnimations()) animation.play();
  });
  await standsStill(page);
  const last = await middle(window);
  const from = (now: number, end: number) => (now - 0.92 * end) / 0.08;
  await expectSamePlace(
    { x: from(first.x, last.x), y: from(first.y, last.y) },
    button,
  );
});

test("a window that opens by itself grows from its middle", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "the window is a sheet there");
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
  await page.goto("/library?add=true&title=Dune");
  const window = findWindow(page);
  await expect(window).toHaveCSS("scale", "0.92");
  // It stands at the top, so its middle is not the screen's.
  const small = await middle(window);
  await window.evaluate((element) => {
    for (const animation of element.getAnimations()) animation.finish();
  });
  await expectSamePlace(await middle(window), small);
});

for (const how of ["mouse", "keyboard"]) {
  test(`a window from a menu grows out of the menu's button, by ${how}`, async ({
    page,
  }) => {
    await setupAdmin(page);
    await createMember(page);
    await page.goto("/settings/household");
    const menu = page.getByRole("button", { name: "More for Ben" });
    const remove = page.getByRole("menuitem", { name: /^Remove/ });
    await menu.scrollIntoViewIfNeeded();
    const button = await middle(menu);
    const held = holdAt(page, "window-in", 0);
    if (how === "mouse") {
      await menu.click();
      await remove.click();
    } else {
      await menu.press("Enter");
      await remove.press("Enter");
    }
    await held;
    await expectSamePlace(
      await growsFrom(page, page.getByRole("dialog", { name: /^Remove/ })),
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
  await createBook(page, { title: "Emma", copy: {} });
  await page.goto("/journal");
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
  await expect(
    goalWindow(page).getByRole("textbox", { name: "Books" }),
  ).toBeFocused();

  const leaving = await holdLeaving(page);
  await goalWindow(page).getByRole("button", { name: "Close" }).click();
  await expect(goalWindow(page)).toHaveCount(0);
  await expect.poll(() => top(leaving.last())).toBeGreaterThan(atRest + 50);
});

test("a window takes a click while it is still growing", async ({ page }) => {
  await setupAdmin(page);
  await createBook(page, { title: "Emma", copy: {} });
  await page.goto("/journal");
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
  await createBook(page, { title: "Emma", copy: {} });
  await page.goto("/journal");
  await setGoal(page).click();
  await goalWindow(page).getByRole("textbox", { name: "Books" }).fill("15");
  const leaving = await holdLeaving(page);

  await page.keyboard.press("Escape");
  // The dark over the page and the window itself, with what was typed.
  await expect(leaving).toHaveCount(2);
  await expect(leaving.last().locator("input").first()).toHaveValue("15");
  await expect(goalWindow(page)).toHaveCount(0);
  await expect(setGoal(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(
    goalWindow(page).getByRole("textbox", { name: "Books" }),
  ).toHaveValue("12");

  await goalWindow(page).getByRole("button", { name: "Close" }).click();
  const { x, y } = await middle(leaving.last());
  expect(
    await page.evaluate(
      ([x, y]) =>
        Boolean(document.elementFromPoint(x, y)?.closest("[data-leaving]")),
      [x, y] as const,
    ),
  ).toBe(false);
  const link = await middle(
    page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: "Library" }),
  );
  await page.mouse.click(link.x, link.y);
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
});

test("a window leaves with what it showed last", async ({ page }) => {
  await setupAdmin(page);
  await createBook(page, { title: "Stoner", copy: {} });
  await page.goto("/people");
  await page.getByRole("button", { name: "Lend a book" }).click();
  const window = page.getByRole("dialog", { name: "Which book?" });
  await window.getByRole("searchbox").fill("Stoner");
  await window.getByRole("button", { name: /Stoner/ }).click();
  const chosen = page.getByRole("dialog", { name: "Lend Stoner" });
  await expect(
    chosen.getByRole("button", { name: "Add a note" }),
  ).toBeVisible();
  const leaving = await holdLeaving(page);
  await page.keyboard.press("Escape");
  await expect(leaving.last()).toContainText("Add a note");
});

test("the question before input is lost leaves together with its window", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/library?add=true&byHand=Dune");
  const title = findWindow(page).getByLabel("Title", { exact: true });
  await title.fill("978");
  await page.keyboard.press("Escape");
  const question = page.getByRole("dialog", { name: /Discard/ });
  await question.getByRole("button", { name: "Keep editing" }).click();
  await expect(page.locator("[data-leaving]")).toHaveCount(0);
  await expect(title).toHaveValue("978");

  await page.keyboard.press("Escape");
  await question.getByRole("button", { name: "Discard" }).click();
  await expect(findWindow(page)).toHaveCount(0);
  await expect(page.locator("[data-leaving]")).toHaveCount(0);
  await expect(findButton(page)).toBeFocused();
});

/** The journal's stopped books, each of which says a message when taken up. */
async function stoppedBooks(page: Page, ...titles: string[]) {
  await setupAdmin(page);
  for (const title of titles) {
    const { id } = await createBook(page, { title, copy: {} });
    await setStatus(page.request, id, "reading");
    await setStatus(page.request, id, "abandoned");
  }
  await page.goto("/journal?list=stopped");
}

const takeUp = (page: Page, title: string) =>
  page.getByRole("button", { name: `Go on reading: ${title}` }).click();

test("a message leaves under the one that follows", async ({ page }) => {
  await stoppedBooks(page, "Dune", "Emma");
  await takeUp(page, "Dune");
  const message = toasts(page).getByRole("listitem");
  await expect(message).toContainText("Dune");
  await standsStill(page);
  const place = await middle(message);

  await holdLeaving(page);
  await takeUp(page, "Emma");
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
  await finishBook(page.request, id, today());
  await page.goto(`/books/${id}`);
  await statusButton(page).click();
  await page.getByRole("menuitem", { name: "Not finished yet" }).click();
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
  await stoppedBooks(page, "Dune");
  await takeUp(page, "Dune");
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
  await stoppedBooks(page, "Dune");
  const stoppedOnItsWay = holdAt(page, "toast-in", 60);
  await takeUp(page, "Dune");
  await stoppedOnItsWay;
  const dismiss = toasts(page).getByRole("button", { name: "Dismiss" });
  await dismiss.click();
  await expect(dismiss).toBeHidden();
});

const coverMoves = "::view-transition-group(book-cover) 370ms";
const pageFades = `::view-transition-old(root) ${quick}ms`;

/**
 * Notes what each change of page animates from now on. The errors include the
 * one of a change that the browser skips because two covers have the name.
 */
async function watchPages(page: Page) {
  const changes: string[][] = [];
  const errors: Error[] = [];
  page.on("pageerror", (error) => errors.push(error));
  await page.exposeFunction("notePage", (animated: string[]) => {
    changes.push(animated);
  });
  await page.addInitScript(() => {
    const noted = new WeakSet<Animation>();
    const look = () => {
      const started = document.getAnimations().filter((animation) => {
        const { pseudoElement } = animation.effect as KeyframeEffect;
        const isNew =
          pseudoElement?.startsWith("::view-transition") &&
          !noted.has(animation);
        if (isNew) noted.add(animation);
        return isNew;
      });
      if (started.length > 0) {
        (
          window as unknown as { notePage: (animated: string[]) => void }
        ).notePage(
          started.map(({ effect }) => {
            const { pseudoElement } = effect as KeyframeEffect;
            return `${pseudoElement} ${effect?.getTiming().duration}ms`;
          }),
        );
      }
      requestAnimationFrame(look);
    };
    look();
  });
  return { changes, errors };
}

/** Stops the next change of page at its start; the returned function goes on. */
async function holdPageChange(page: Page) {
  const held = page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const look = () => {
          const running = document
            .getAnimations()
            .filter(({ effect }) =>
              (effect as KeyframeEffect).pseudoElement?.startsWith(
                "::view-transition",
              ),
            );
          if (running.length === 0) return requestAnimationFrame(look);
          for (const animation of running) {
            animation.pause();
            animation.currentTime = 0;
          }
          resolve();
        };
        look();
      }),
  );
  return {
    held,
    goOn: () =>
      page.evaluate(() => {
        for (const animation of document.getAnimations()) animation.play();
      }),
  };
}

/** The covers that carry the name now, by which the browser moves one. */
const travelling = (page: Page) =>
  page.evaluate(
    () =>
      [...document.querySelectorAll("*")].filter(
        (element) =>
          getComputedStyle(element).viewTransitionName === "book-cover",
      ).length,
  );

const bookLink = (page: Page, title: string) =>
  page
    .getByRole("list", { name: "Books" })
    .getByRole("link", { name: new RegExp(title) });

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name, exact: true });

/** Enough books for a list that scrolls. */
async function fillLibrary(page: Page) {
  for (let i = 1; i <= 24; i++) {
    await createBook(page, {
      title: `Book ${String(i).padStart(2, "0")}`,
      authors: ["Ann Author"],
      copy: {},
    });
  }
}

/** Lets the details of books wait until the returned function is called. */
async function holdDetails(page: Page) {
  const answer = Promise.withResolvers<void>();
  await page.route(/\/api\/v1\/books\/[^/?]+$/, async (route) => {
    await answer.promise;
    await route.continue();
  });
  return answer.resolve;
}

for (const view of ["grid", "list"]) {
  test(`a cover travels from the ${view} to its page and back`, async ({
    page,
    isMobile,
  }) => {
    test.skip(view === "list" && isMobile, "phones have the grid only");
    await setupAdmin(page);
    await fillLibrary(page);
    const { changes, errors } = await watchPages(page);
    await page.addInitScript(
      (view) => localStorage.setItem("library.view", view),
      view,
    );
    await page.goto("/library?sort=title");
    await bookLink(page, "Book 12").scrollIntoViewIfNeeded();
    const scrolled = await page.evaluate(() => scrollY);
    const answer = await holdDetails(page);
    await bookLink(page, "Book 12").click();
    await expect(heading(page, "Book 12")).toBeVisible();
    await expect(page.getByRole("main")).toContainText("Ann Author");
    await expect.poll(() => changes).toHaveLength(1);
    answer();
    await expect(heading(page, "Details")).toBeVisible();
    await standsStill(page);

    await page.goBack();
    await expect(bookLink(page, "Book 12")).toBeVisible();
    await expect.poll(() => changes).toHaveLength(2);
    await expect(page).toHaveURL(/\/library\?sort=title$/);
    const now = await page.evaluate(() => scrollY);
    expect(Math.abs(now - scrolled)).toBeLessThanOrEqual(2);

    for (const animated of changes) {
      expect(animated.filter((one) => one === coverMoves)).toHaveLength(1);
      expect(animated).toContain(pageFades);
    }
    expect(errors).toEqual([]);
  });
}

test("details that arrive while the cover is on its way do not stop it", async ({
  page,
}) => {
  await setupAdmin(page);
  await createBook(page, { title: "Stoner", copy: {} });
  await page.goto("/library");
  const answer = await holdDetails(page);
  const { held, goOn } = await holdPageChange(page);
  await bookLink(page, "Stoner").click();
  await held;
  answer();
  await expect(heading(page, "Details")).toBeVisible();
  expect(
    await page.evaluate(() =>
      document.documentElement.matches(":active-view-transition"),
    ),
  ).toBe(true);
  expect(await travelling(page)).toBe(1);
  await goOn();
  await standsStill(page);
});

test("a page takes clicks while a cover is still on its way there", async ({
  page,
  isMobile,
}) => {
  await setupAdmin(page);
  await createBook(page, { title: "Dune", copy: {} });
  await createBook(page, { title: "Stoner", copy: {} });
  await page.goto("/library");
  const there = await holdPageChange(page);
  await bookLink(page, "Stoner").click();
  await there.held;
  const cover = page.getByRole("button", { name: "Choose cover" });
  const { x, y } = await middle(cover);
  await page.mouse.click(x, y);
  const picker = page.getByRole("dialog", { name: "Choose cover" });
  await expect(picker).toBeVisible();
  await there.goOn();
  await picker.getByRole("button", { name: "Close" }).click();
  await standsStill(page);

  const back = await holdPageChange(page);
  await page.goBack();
  await back.held;
  // The cover stays on the page's sheet, behind what stands around it.
  const cutOff = await page.evaluate(() => {
    const { clipPath } = getComputedStyle(
      document.documentElement,
      "::view-transition",
    );
    return (clipPath.match(/[\d.]+/g) ?? []).map(Number);
  });
  const bar = await page
    .getByRole("navigation", { name: "Main" })
    .evaluate((bar) => innerHeight - bar.getBoundingClientRect().top);
  expect(cutOff).toEqual(isMobile ? [0, 0, bar] : [10, 10, 10, 244]);
  const other = await middle(bookLink(page, "Dune"));
  await page.mouse.click(other.x, other.y);
  await expect(heading(page, "Dune")).toBeVisible();
});

test("a cover travels only from and to a place in sight", async ({ page }) => {
  await setupAdmin(page);
  await fillLibrary(page);
  const { changes, errors } = await watchPages(page);
  await page.goto("/library");
  await bookLink(page, "Book 01").click();
  await expect(heading(page, "Details")).toBeVisible();
  await expect.poll(() => changes.at(-1)).toContain(coverMoves);
  await standsStill(page);

  // Not back, so the list starts at its top.
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Library", exact: true })
    .click();
  await expect(bookLink(page, "Book 24")).toBeVisible();
  await expect.poll(() => changes).toHaveLength(2);
  expect(changes[1]).not.toContain(coverMoves);
  expect(await travelling(page)).toBe(0);
  expect(errors).toEqual([]);
});

test("one cover travels when its book is there twice", async ({ page }) => {
  await setupAdmin(page);
  await createBook(page, { title: "Dune", copy: {} });
  await createBook(page, { title: "Stoner", copy: {} });
  const { changes, errors } = await watchPages(page);
  await page.goto("/library");
  await bookLink(page, "Stoner").evaluate((link) => {
    const card = link.closest("li") as Element;
    card.before(card.cloneNode(true));
  });
  const second = bookLink(page, "Stoner").last();
  const { x: left } = await middle(second);
  const { held } = await holdPageChange(page);
  await second.click();
  await held;
  await expect.poll(() => changes.at(-1)).toContain(coverMoves);
  const cover = await page.evaluate(() => {
    const { transform, width } = getComputedStyle(
      document.documentElement,
      "::view-transition-group(book-cover)",
    );
    return new DOMMatrix(transform).e + Number.parseFloat(width) / 2;
  });
  expect(Math.abs(cover - left)).toBeLessThan(3);
  expect(errors).toEqual([]);
});

test("a window that closes with its page does not stay on the next one", async ({
  page,
}) => {
  await stopClock(page, december);
  await setupAdmin(page);
  const { id } = await createBook(page, { title: "Stoner", copy: {} });
  await finishBook(page.request, id, "2026-12-01");
  await page.goto("/journal");
  await page.getByRole("button", { name: /^December/ }).click();
  await standsStill(page);
  const leaving = await holdLeaving(page);
  await page.getByRole("dialog").getByRole("link", { name: "Stoner" }).click();
  await expect(heading(page, "Stoner")).toBeVisible();
  await expect(leaving).toHaveCount(0);
});

test("a click into a change of page that has just begun is no error", async ({
  page,
}) => {
  await setupAdmin(page);
  await createBook(page, { title: "Dune", copy: {} });
  await createBook(page, { title: "Stoner", copy: {} });
  const { errors } = await watchPages(page);
  await page.goto("/library");
  // The code of the book page is loaded by the second time.
  for (const wait of [0, 0, 4, 8, 12]) {
    await expect(bookLink(page, "Dune")).toBeVisible();
    await standsStill(page);
    await page.evaluate(async (wait) => {
      const [stoner, dune] = document.querySelectorAll<HTMLElement>(
        '[aria-label="Books"] a',
      );
      dune?.click();
      await new Promise((resolve) => setTimeout(resolve, wait));
      stoner?.click();
    }, wait);
    // The first book once the list, and with it the second click, is gone.
    await expect(
      page.getByRole("heading", { name: /^(Dune|Stoner)$/ }),
    ).toBeVisible();
    await standsStill(page);
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: "Library" })
      .click();
  }
  expect(errors).toEqual([]);
});

test("a page that the browser has moved in does not fade as well", async ({
  page,
}) => {
  await setupAdmin(page);
  const { changes } = await watchPages(page);
  await page.goto("/library");
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "People" })
    .click();
  await expect(heading(page, "People")).toBeVisible();
  await expect.poll(() => changes).toEqual([[pageFades]]);
  await standsStill(page);
  await page.evaluate(() =>
    Object.defineProperty(PopStateEvent.prototype, "hasUAVisualTransition", {
      get: () => true,
    }),
  );
  await page.goBack();
  await expect(heading(page, "Library")).toBeVisible();
  // As long as a fade would take to be seen.
  await page.waitForTimeout(2 * quick);
  expect(changes).toHaveLength(1);
});

/** What a book in the library's list does, by its title. */
type Settling = {
  title: string;
  changes: string;
  ms: number;
  easing: string;
};

/** Notes each movement and fade of the library's books from now on. */
async function watchBooks(page: Page) {
  const seen: Settling[] = [];
  await page.exposeFunction("noteBook", (book: Settling) => {
    seen.push(book);
  });
  await page.addInitScript(() => {
    const noted = new WeakSet<Animation>();
    const look = () => {
      for (const animation of document.getAnimations()) {
        const { target } = animation.effect as KeyframeEffect;
        if (noted.has(animation) || !target?.matches("[data-settles]"))
          continue;
        noted.add(animation);
        const [frame = {}] = (
          animation.effect as KeyframeEffect
        ).getKeyframes();
        (window as unknown as { noteBook: (book: Settling) => void }).noteBook({
          title: /Book \d+/.exec(target.textContent ?? "")?.[0] ?? "",
          changes: "translate" in frame ? "place" : "opacity",
          ms: Number(animation.effect?.getTiming().duration),
          easing: animation.effect?.getTiming().easing ?? "",
        });
      }
      requestAnimationFrame(look);
    };
    look();
  });
  return seen;
}

const titles = (seen: Settling[], changes: string) =>
  seen
    .filter((book) => book.changes === changes)
    .map(({ title }) => title)
    .sort();

/**
 * Stops the next movement of the books after `ms`; the returned function goes
 * on. Each is stopped as it starts: on a slow computer a fade is over before
 * the next frame is drawn.
 */
async function holdBooks(page: Page, ms = 0) {
  const held = page.evaluate(
    (ms) =>
      new Promise<void>((resolve) => {
        const { animate } = Element.prototype;
        Element.prototype.animate = function (...how) {
          const animation = animate.apply(this, how);
          if (this.matches("[data-settles]")) {
            animation.pause();
            const end = Number(animation.effect?.getTiming().duration);
            animation.currentTime = Math.min(ms, end - 1);
            // All of one movement start together.
            queueMicrotask(() => {
              Element.prototype.animate = animate;
              resolve();
            });
          }
          return animation;
        };
      }),
    ms,
  );
  return {
    held,
    goOn: () =>
      page.evaluate(() => {
        for (const animation of document.getAnimations()) animation.play();
      }),
  };
}

/** Where the books are on the screen, by title. */
const placesOf = (page: Page) =>
  page.evaluate(() =>
    Object.fromEntries(
      [...document.querySelectorAll('[aria-label="Books"] [data-settles]')].map(
        (book) => {
          const { left, top } = book.getBoundingClientRect();
          return [/Book \d+/.exec(book.textContent ?? "")?.[0], { left, top }];
        },
      ),
    ),
  );

/** That those of `now` are where they were `before`, to the pixel. */
function expectSamePlaces(
  now: Awaited<ReturnType<typeof placesOf>>,
  before: Awaited<ReturnType<typeof placesOf>>,
  ...books: string[]
) {
  for (const title of books) {
    const [from, to] = [before[title], now[title]];
    expect(from, title).toBeDefined();
    expect(Math.abs((to?.left ?? 0) - (from?.left ?? 0)), title).toBeLessThan(
      1,
    );
    expect(Math.abs((to?.top ?? 0) - (from?.top ?? 0)), title).toBeLessThan(1);
  }
}

const search = (page: Page, text: string) => searchInAddress(page, text);

const shownBooks = (page: Page) =>
  page.getByRole("list", { name: "Books" }).getByRole("listitem");

for (const view of ["grid", "list"]) {
  test(`books that stay in the ${view} move from where they were`, async ({
    page,
    isMobile,
  }) => {
    test.skip(view === "list" && isMobile, "phones have the grid only");
    await setupAdmin(page);
    await fillLibrary(page);
    const seen = await watchBooks(page);
    await page.addInitScript(
      (view) => localStorage.setItem("library.view", view),
      view,
    );
    await page.goto("/library?sort=title");
    await expect(shownBooks(page)).toHaveCount(24);
    const before = await placesOf(page);
    const { held, goOn } = await holdBooks(page);
    await search(page, "Book 1");
    await held;
    await expect(shownBooks(page)).toHaveCount(10);
    expectSamePlaces(await placesOf(page), before, "Book 10", "Book 12");
    // Those that leave are only a picture any more.
    await expect(page.locator("[data-settles]")).not.toHaveCount(10);
    await goOn();
    await standsStill(page);
    await expect(page.locator("[data-settles]")).toHaveCount(10);

    expect(titles(seen, "place")).toContain("Book 12");
    expect(titles(seen, "place")).not.toContain("Book 01");
    expect(titles(seen, "opacity")).toContain("Book 01");
    expect(titles(seen, "opacity")).not.toContain("Book 12");
    for (const { changes, ms, easing } of seen) {
      expect(ms).toBe(changes === "place" ? 520 : quick);
      if (changes === "place") expect(easing).toMatch(/^linear\(/);
    }

    seen.length = 0;
    await search(page, "");
    await expect(shownBooks(page)).toHaveCount(24);
    await standsStill(page);
    expect(titles(seen, "place")).toContain("Book 12");
    expect(titles(seen, "opacity")).toContain("Book 01");
  });
}

test("a newer filter takes the books over from where they are", async ({
  page,
}) => {
  await setupAdmin(page);
  await fillLibrary(page);
  await page.goto("/library?sort=title");
  await expect(shownBooks(page)).toHaveCount(24);
  const first = await holdBooks(page, 120);
  await search(page, "Book 1");
  await first.held;
  const onTheWay = await placesOf(page);
  const fading = await page
    .locator("[data-settles]", { hasText: "Book 02" })
    .evaluate((book) => Number(getComputedStyle(book).opacity));
  expect(fading).toBeGreaterThan(0);
  expect(fading).toBeLessThan(1);

  const second = await holdBooks(page);
  await search(page, "Book");
  await second.held;
  await expect(shownBooks(page)).toHaveCount(24);
  expectSamePlaces(await placesOf(page), onTheWay, "Book 10", "Book 12");
  const back = page.locator("[data-settles]", { hasText: "Book 02" });
  await expect(back).toHaveCount(1);
  expect(
    await back.evaluate((book) => Number(getComputedStyle(book).opacity)),
  ).toBeCloseTo(fading, 1);
  await second.goOn();
  await standsStill(page);
});

test("a book that fits every letter typed stays in sight", async ({ page }) => {
  await setupAdmin(page);
  await fillLibrary(page);
  await createBook(page, { title: "Atlas", copy: {} });
  const seen = await watchBooks(page);
  await page.goto("/library?sort=title");
  await expect(shownBooks(page)).toHaveCount(25);
  await shownBooks(page)
    .filter({ hasText: "Book 12" })
    .evaluate((book) => {
      const look = () => {
        if (!book.isConnected) document.body.dataset.wasGone = "";
        requestAnimationFrame(look);
      };
      look();
    });
  const asked: string[] = [];
  await page.route(/\/api\/v1\/books\?/, async (route) => {
    asked.push(new URL(route.request().url()).searchParams.get("q") ?? "");
    await new Promise((resolve) => setTimeout(resolve, 200));
    await route.continue();
  });
  // Slower than the answer takes, so that each letter asks.
  for (const end of [1, 2, 3, 4, 5, 6, 7]) {
    await search(page, "Book 12".slice(0, end));
    await page.waitForTimeout(400);
  }
  await expect(shownBooks(page)).toHaveText([/Book 12/]);
  await standsStill(page);
  expect(asked).toContain("Bo");
  expect(titles(seen, "opacity")).not.toContain("Book 12");
  await expect(page.locator("[data-was-gone]")).toHaveCount(0);
});

test("a book that leaves does not take the click for what is under it", async ({
  page,
}) => {
  await setupAdmin(page);
  await fillLibrary(page);
  await page.goto("/library?sort=title");
  await expect(shownBooks(page)).toHaveCount(24);
  const { held } = await holdBooks(page);
  await search(page, "Zauberberg");
  await held;
  const button = await middle(
    page.getByRole("button", { name: "Clear search and filters" }),
  );
  // Off its middle, which on a phone lies between two rows of books.
  const [x, y] = [button.x, button.y + 16];
  const over = await page.locator("[data-settles]").evaluateAll(
    (books, { x, y }) =>
      books.filter((book) => {
        const { left, top, right, bottom } = book.getBoundingClientRect();
        return left < x && x < right && top < y && y < bottom;
      }).length,
    { x, y },
  );
  expect(over).toBe(1);
  await page.mouse.click(x, y);
  await expect(shownBooks(page)).toHaveCount(24);
});

test("a removed book leaves like one that a filter leaves out", async ({
  page,
}) => {
  await setupAdmin(page);
  await fillLibrary(page);
  const seen = await watchBooks(page);
  await page.goto("/library?sort=title");
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.getByRole("checkbox", { name: "Book 01" }).check();
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(shownBooks(page)).toHaveCount(23);
  await standsStill(page);
  expect(titles(seen, "opacity")).toEqual(["Book 01"]);
  expect(titles(seen, "place")).toContain("Book 02");

  seen.length = 0;
  await toasts(page).getByRole("button", { name: "Undo" }).click();
  await expect(shownBooks(page)).toHaveCount(24);
  await standsStill(page);
  expect(titles(seen, "opacity")).toEqual(["Book 01"]);
  expect(titles(seen, "place")).toContain("Book 02");
});

test("books stand still when the library opens and when more of them load", async ({
  page,
}) => {
  await setupAdmin(page);
  await fillLibrary(page);
  for (let i = 25; i <= 45; i++)
    await createBook(page, { title: `Book ${i}`, copy: {} });
  const seen = await watchBooks(page);
  await page.goto("/library?sort=title");
  await expect(page.getByText("30 of 45 shown")).toBeVisible();
  await expect(async () => {
    await shownBooks(page).last().scrollIntoViewIfNeeded();
    await expect(page.getByText("45 of 45 shown")).toBeVisible({
      timeout: 500,
    });
  }).toPass();
  await bookLink(page, "Book 40").click();
  await expect(heading(page, "Details")).toBeVisible();
  await page.goBack();
  await expect(bookLink(page, "Book 40")).toBeInViewport();
  await standsStill(page);

  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "People" })
    .click();
  await expect(heading(page, "People")).toBeVisible();
  await page.evaluate(() => history.pushState({}, "", "/library?q=Book+1"));
  await page.evaluate(() => dispatchEvent(new PopStateEvent("popstate")));
  await expect(shownBooks(page)).toHaveCount(10);
  await standsStill(page);
  expect(seen).toEqual([]);
});

test("a filter leaves the page where it has been scrolled to", async ({
  page,
}) => {
  await setupAdmin(page);
  await fillLibrary(page);
  await page.goto("/library?sort=title&q=Book");
  await expect(page.getByText("24 of 24 books")).toBeVisible();
  await expect(shownBooks(page)).toHaveCount(24);
  await page.evaluate(() => scrollTo(0, 40));
  await page
    .getByRole("button", { name: "Remove filter Search: Book" })
    .click();
  await expect(page).not.toHaveURL(/q=Book/);
  await expect(page.getByText("24 books", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => scrollY)).toBe(40);
});

test.describe("with reduced motion, in the library", () => {
  test.use({ reducedMotion: "reduce" });

  test("books change places at once and fade", async ({ page }) => {
    await setupAdmin(page);
    await fillLibrary(page);
    const seen = await watchBooks(page);
    await page.goto("/library?sort=title");
    await expect(shownBooks(page)).toHaveCount(24);
    await search(page, "Book 1");
    await expect(shownBooks(page)).toHaveCount(10);
    await standsStill(page);
    expect(titles(seen, "opacity")).toContain("Book 01");
    for (const { changes, ms } of seen) {
      if (changes === "place") expect(ms).toBeLessThanOrEqual(1);
      else expect(ms).toBe(quick);
    }
  });
});

/** The audiobook "Two Files", looked at, with the large player closed. */
async function listenToTwoFiles(page: Page, audiobookDir: string) {
  await page.setViewportSize({ width: 390, height: 844 });
  await setupAdmin(page);
  const book = await importAudiobook(page, audiobookDir, "Two Files", [
    "01 one.mp3",
    "02 two.mp3",
  ]);
  await page.goto(`/books/${book.id}`);
  await page.getByRole("button", { name: "Listen", exact: true }).click();
  await page.getByRole("button", { name: "Just looking" }).click();
}

test("the cover flies to the large player and not between its views", async ({
  page,
  audiobookDir,
}) => {
  await listenToTwoFiles(page, audiobookDir);
  // A flight is a picture of the cover put on the page's body.
  await page.evaluate(() => {
    new MutationObserver((records) => {
      for (const node of records.flatMap((record) => [...record.addedNodes])) {
        if (node instanceof HTMLElement && node.style.zIndex === "100")
          document.body.dataset.flights = `${Number(document.body.dataset.flights ?? 0) + 1}`;
      }
    }).observe(document.body, { childList: true });
  });
  const large = await openPlayer(page, "Two Files");
  await standsStill(page);
  await expect(page.locator("body")).toHaveAttribute("data-flights", "1");
  await large.getByRole("button", { name: "Transcript", exact: true }).click();
  await large.getByRole("button", { name: "Player", exact: true }).click();
  await expect(large.getByRole("button", { name: "Chapters" })).toBeVisible();
  await expect(page.locator("body")).toHaveAttribute("data-flights", "1");
});

test("closed while it grows, the large player turns round from there", async ({
  page,
  audiobookDir,
}) => {
  await listenToTwoFiles(page, audiobookDir);
  const held = holdAt(page, "player-in", 120);
  const large = await openPlayer(page, "Two Files");
  await held;
  const cut = (element: Element) => getComputedStyle(element).clipPath;
  const there = await large.evaluate(cut);
  await page.evaluate(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(
      "[data-leaving] { animation-play-state: paused !important; }",
    );
    document.adoptedStyleSheets.push(sheet);
  });
  await page.keyboard.press("Escape");
  expect(
    await page.locator("[data-player-full][data-leaving]").evaluate(cut),
  ).toBe(there);
});

test("a picker's popup touches the field it fills and is as wide as it", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "a phone has a sheet");
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);
  const field = detail(page, "Genre");
  await expect(field).toBeVisible();
  await standsStill(page);
  await field.scrollIntoViewIfNeeded();
  const above = await field.boundingBox();
  await field.click();
  const popup = page.getByRole("dialog", { name: "Genre" });
  await expect(popup).toBeVisible();
  await standsStill(page);
  const below = await popup.boundingBox();
  // Under the field, or over it where there is no room below.
  const under = (below?.y ?? 0) - (above?.y ?? 0) - (above?.height ?? 0);
  const over = (above?.y ?? 0) - (below?.y ?? 0) - (below?.height ?? 0);
  expect(Math.min(Math.abs(under), Math.abs(over))).toBeLessThanOrEqual(1);
  expect(below?.width).toBeCloseTo(Math.max(above?.width ?? 0, 288), 0);
});

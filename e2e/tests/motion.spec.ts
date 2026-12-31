import type { Page } from "@playwright/test";
import { createBook } from "../catalogue.ts";
import { december, expect, setupAdmin, stopClock, test } from "../fixtures.ts";
import { finishBook } from "../reading.ts";
import { toasts } from "../toast.ts";

test.use({ reducedMotion: "no-preference" });

type Motion = { name: string; changes: string[]; ms: number };

/** The time of a fade, in milliseconds. */
const quick = 160;

const placeOrSize =
  /^(transform|translate|scale|rotate|offset.*|(min|max)?-?(width|height)|top|right|bottom|left|inset.*|margin.*)$/i;

const isRing = ({ name }: Motion) => name.startsWith("ring-");
const moves = ({ changes }: Motion) =>
  changes.some((property) => placeOrSize.test(property));

/** Notes every animation and transition that runs on the page from now on. */
async function watchMotion(page: Page) {
  const seen: Motion[] = [];
  await page.exposeFunction("noteMotion", (motion: Motion) => {
    seen.push(motion);
  });
  await page.addInitScript(() => {
    const noted = new WeakSet<Animation>();
    const look = () => {
      for (const animation of document.getAnimations()) {
        if (noted.has(animation) || animation.playState !== "running") continue;
        noted.add(animation);
        const effect = animation.effect as KeyframeEffect;
        const about = ["offset", "computedOffset", "easing", "composite"];
        (
          window as unknown as { noteMotion: (motion: Motion) => void }
        ).noteMotion({
          name:
            animation instanceof CSSAnimation
              ? animation.animationName
              : "transition",
          changes: effect
            .getKeyframes()
            .flatMap((frame) => Object.keys(frame))
            .filter((key) => !about.includes(key)),
          ms: Number(effect.getComputedTiming().duration),
        });
      }
      requestAnimationFrame(look);
    };
    look();
  });
  return seen;
}

/** Until then a step may leave the page before its motion was seen. */
const standsStill = (page: Page) =>
  page.waitForFunction(() =>
    document.getAnimations().every(({ playState }) => playState !== "running"),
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
  test.use({ reducedMotion: "reduce" });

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
    // Something was there to be seen.
    expect(others).not.toEqual([]);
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
  const moving = others.filter(moves).map(({ ms }) => ms);
  expect(new Set(moving)).toEqual(new Set([370, 520, 600]));
  const fading = others.filter((motion) => !moves(motion));
  expect(new Set(fading.map(({ ms }) => ms))).toEqual(new Set([quick]));
});

test("a message takes a click while it is still arriving", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/statistics");
  await page.getByRole("button", { name: "Set goal" }).click();
  const dialog = page.getByRole("dialog", { name: /^Reading goal for/ });
  await dialog.getByLabel("Books").fill("10");
  const stoppedOnItsWay = page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const look = () => {
          const arrival = document
            .getAnimations()
            .find(
              (animation) =>
                animation instanceof CSSAnimation &&
                animation.animationName === "toast-in",
            );
          if (!arrival) return requestAnimationFrame(look);
          arrival.pause();
          arrival.currentTime = 60;
          resolve();
        };
        look();
      }),
  );
  await dialog.getByRole("button", { name: "Save" }).click();
  await stoppedOnItsWay;
  const dismiss = toasts(page).getByRole("button", { name: "Dismiss" });
  await dismiss.click();
  await expect(dismiss).toBeHidden();
});

import { expect, setupAdmin, test } from "../fixtures.ts";

test.use({ viewport: { width: 390, height: 600 } });

test("choosing a genre brings its editor into view with focus", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/settings/genres");
  const genres = page.getByRole("list", { name: "Genres" });
  await genres.getByRole("button", { name: /^Crime/ }).click();
  const genre = page.getByRole("region", { name: "Crime" });
  await expect(genre.getByRole("heading", { name: "Crime" })).toBeFocused();
  await expect(genre).toBeInViewport({ ratio: 0.9 });
});

import { createLocation } from "../catalogue.ts";
import { expect, setupAdmin, test } from "../fixtures.ts";

test.use({ viewport: { width: 390, height: 600 } });

test("choosing a genre or place brings its editor into view with focus", async ({
  page,
}) => {
  await setupAdmin(page);
  for (const name of [
    "Attic",
    "Cellar",
    "Garage",
    "Hall",
    "Kitchen",
    "Study",
  ]) {
    await createLocation(page, name);
  }

  await page.goto("/settings/genres");
  const genres = page.getByRole("list", { name: "Genres" });
  await genres.getByRole("button", { name: /^Crime/ }).click();
  const genre = page.getByRole("region", { name: "Crime" });
  await expect(genre.getByRole("heading", { name: "Crime" })).toBeFocused();
  await expect(genre).toBeInViewport({ ratio: 0.9 });

  await page.goto("/locations");
  const places = page.getByRole("list", { name: "Locations" });
  await places.getByRole("button", { name: /^Study/ }).click();
  const place = page.getByRole("region", { name: "Study" });
  await expect(place.getByRole("heading", { name: "Study" })).toBeFocused();
  await expect(place).toBeInViewport({ ratio: 0.9 });
});

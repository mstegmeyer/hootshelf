import { expect, test } from "vitest";
import { parseYouTab, tabFit, youTabs } from "./tabs.ts";

test("a link opens a tab, and anything else the first one", () => {
  expect(youTabs).toHaveLength(6);
  for (const tab of youTabs) expect(parseYouTab(tab)).toBe(tab);
  expect(parseYouTab("phone")).toBe("phone");
  expect(parseYouTab(undefined)).toBe("you");
  expect(parseYouTab(["genres"])).toBe("you");
  // An old name must not leave an empty page.
  expect(parseYouTab("server")).toBe("you");
});

test("three tabs stand in a row up to the size at which a word would be cut", () => {
  expect(tabFit(358, 1)).toMatchObject({ columns: 3 });
  expect(tabFit(358, 1.2)).toMatchObject({ columns: 3 });
  expect(tabFit(358, 1.35)).toMatchObject({ columns: 2 });
  // The narrowest phones, at their ordinary size.
  expect(tabFit(288, 1)).toMatchObject({ columns: 3 });
  expect(tabFit(288, 1.1)).toMatchObject({ columns: 2 });
  expect(tabFit(640, 2)).toMatchObject({ columns: 3 });
});

test("the words stop growing where two in a row would be cut", () => {
  expect(tabFit(358, 1).largestText).toBeGreaterThan(1);
  const { columns, largestText } = tabFit(358, 3.1);
  expect(columns).toBe(2);
  expect(largestText).toBeGreaterThan(1.7);
  expect(largestText).toBeLessThan(2);
});

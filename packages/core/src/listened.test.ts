import { expect, test } from "vitest";
import { latestListened } from "./listened.ts";

const read = (
  title: string,
  startedOn: string | null,
  endedOn: string | null,
  status = "read",
) => ({ title, startedOn, endedOn, status });

test("begins with what is being listened to, then the last finished", () => {
  const reads = [
    read("No dates", null, null),
    read("Finished in May", "2026-01-02", "2026-05-10"),
    read("Started in March", "2026-03-01", null, "reading"),
    read("Stopped in June", "2026-06-01", "2026-06-03", "abandoned"),
    read("Started in April", "2026-04-01", null, "reading"),
  ];
  expect(latestListened(reads).map(({ title }) => title)).toEqual([
    "Started in April",
    "Started in March",
    "Stopped in June",
    "Finished in May",
    "No dates",
  ]);
});

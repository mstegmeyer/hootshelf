import { expect, test } from "vitest";
import { latestSender } from "./latest-sender.ts";

const setup = () => {
  const sent: string[] = [];
  const answers: ((error?: string) => void)[] = [];
  const settled: unknown[] = [];
  const choose = latestSender<string>(
    (value) => {
      sent.push(value);
      return new Promise<void>((resolve, reject) => {
        answers.push((error) => (error ? reject(error) : resolve()));
      });
    },
    (error) => settled.push(error),
  );
  const answer = async (error?: string) => {
    answers.shift()?.(error);
    await new Promise((resolve) => setTimeout(resolve));
  };
  return { sent, settled, choose, answer };
};

test("sends one after the other, and of those waiting only the last", async () => {
  const { sent, settled, choose, answer } = setup();
  choose("a");
  choose("b");
  choose("c");
  expect(sent).toEqual(["a"]);
  await answer("refused, but no longer wanted");
  expect(sent).toEqual(["a", "c"]);
  expect(settled).toEqual([]);
  await answer();
  expect(settled).toEqual([null]);
});

test("says why the last one failed and goes on with the next choice", async () => {
  const { sent, settled, choose, answer } = setup();
  choose("a");
  await answer("refused");
  choose("b");
  expect(sent).toEqual(["a", "b"]);
  expect(settled).toEqual(["refused"]);
});

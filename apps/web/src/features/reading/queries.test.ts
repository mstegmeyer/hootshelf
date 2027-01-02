import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import {
  currentQuery,
  isBeingRead,
  type MyReading,
  myReadingQuery,
  type ReadingItem,
} from "./queries";

const setup = () => {
  const queryClient = new QueryClient();
  return {
    queryClient,
    setBook: (status: string, updatedAt: number) =>
      queryClient.setQueryData(
        myReadingQuery("dune").queryKey,
        { current: { status } } as MyReading,
        { updatedAt },
      ),
    setList: (ids: string[], updatedAt: number) =>
      queryClient.setQueryData(
        currentQuery.queryKey,
        { items: ids.map((id) => ({ book: { id } }) as ReadingItem) },
        { updatedAt },
      ),
  };
};

describe("isBeingRead", () => {
  it("knows nothing without an answer", () => {
    expect(isBeingRead(setup().queryClient, "dune")).toBe(false);
  });

  it("goes by the one answer there is", () => {
    const { queryClient, setBook } = setup();
    setBook("reading", 1);
    expect(isBeingRead(queryClient, "dune")).toBe(true);
    setBook("read", 2);
    expect(isBeingRead(queryClient, "dune")).toBe(false);
  });

  it("goes by the newer of two answers", () => {
    const { queryClient, setBook, setList } = setup();
    setList([], 1);
    setBook("reading", 2);
    expect(isBeingRead(queryClient, "dune")).toBe(true);
    setList(["emma"], 3);
    expect(isBeingRead(queryClient, "dune")).toBe(false);
    setList(["emma", "dune"], 4);
    expect(isBeingRead(queryClient, "dune")).toBe(true);
    setBook("abandoned", 5);
    expect(isBeingRead(queryClient, "dune")).toBe(false);
  });
});

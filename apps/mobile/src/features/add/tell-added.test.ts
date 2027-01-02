import { beforeEach, expect, test, vi } from "vitest";
import { tellAdded } from "./tell-added.ts";

const refresh = vi.hoisted(() => vi.fn());
const show = vi.hoisted(() => vi.fn());

vi.mock("i18next", () => ({ t: (key: string) => key }));
vi.mock("../sync/refresh.ts", () => ({
  refresh,
  refreshCopy: () => new Promise(() => {}),
}));
vi.mock("../sync/save-change.ts", () => ({ queueChange: () => {} }));
vi.mock("../shell/snackbar.tsx", () => ({ showSnackbar: show }));
vi.mock("../session/session.ts", () => ({
  getSession: () => ({ user: { id: "me" } }),
}));
vi.mock("../server/call.ts", () => ({}));
vi.mock("../reading/clear-status.ts", () => ({}));
vi.mock("../../local-db.ts", () => ({ localDb: {} }));

const added = {
  bookId: "a",
  title: "Momo",
  newBook: false,
  copyIds: ["c"],
  files: [],
};

beforeEach(() => show.mockClear());

test("without the copy the message comes at once, with no Undo", async () => {
  refresh.mockResolvedValue(false);
  await tellAdded(added, "added");
  expect(show).toHaveBeenCalledWith({ message: "added" });
});

test("with the copy it offers Undo", async () => {
  refresh.mockResolvedValue(true);
  await tellAdded(added, "added");
  expect(show.mock.calls[0]?.[0]).toHaveProperty("action");
});

import type { FileChooser, Page } from "@playwright/test";

type Files = Parameters<FileChooser["setFiles"]>[0];

export const findWindow = (page: Page) =>
  page.getByRole("dialog", { name: "Find or add" });

export async function openFind(page: Page) {
  await page.goto("/library");
  await page.getByRole("button", { name: "Find or add" }).first().click();
  return findWindow(page);
}

export async function chooseFiles(
  page: Page,
  files: Files,
  command = "Upload files",
) {
  const chooser = page.waitForEvent("filechooser");
  await findWindow(page).getByRole("option", { name: command }).click();
  await (await chooser).setFiles(files);
}

export async function uploadFiles(page: Page, files: Files) {
  await openFind(page);
  await chooseFiles(page, files);
  return findWindow(page);
}

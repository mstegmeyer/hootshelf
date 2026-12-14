import { useEffect } from "react";
import { useTranslation } from "react-i18next";

/**
 * Sets the browser's document title and returns the function that puts back
 * the title it replaced.
 */
export function applyDocumentTitle(title: string): () => void {
  const previous = document.title;
  document.title = title;
  return () => {
    document.title = previous;
  };
}

/**
 * Titles the page as "<page> · Hootshelf" in the interface language, and
 * restores the earlier title when the page is left. Without a page (a book
 * not loaded yet) the title is the app name alone.
 */
export function useDocumentTitle(page: string | undefined) {
  const { t } = useTranslation("common");
  const appName = t("appName");
  const title = page ? t("documentTitle", { page, appName }) : appName;
  useEffect(() => applyDocumentTitle(title), [title]);
}

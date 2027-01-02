const litMs = 2000;

/**
 * Scrolls to the setting once its page has it, lights it up for a moment and
 * gives it the focus, which would go with the search result otherwise.
 */
export function lightUp(root: HTMLElement, id: string) {
  const find = () => {
    const found = root.querySelector<HTMLElement>(`[id="${id}"]`);
    if (!found) return false;
    found.scrollIntoView({ block: "start", behavior: "instant" });
    found.tabIndex = -1;
    found.focus({ preventScroll: true });
    found.dataset.lit = "";
    setTimeout(() => delete found.dataset.lit, litMs);
    return true;
  };
  // After the render that follows the address.
  requestAnimationFrame(() => {
    if (find()) return;
    const observer = new MutationObserver(() => {
      if (find()) observer.disconnect();
    });
    observer.observe(root, { childList: true, subtree: true });
    setTimeout(() => observer.disconnect(), 10_000);
  });
}

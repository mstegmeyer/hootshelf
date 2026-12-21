import { useEffect, useRef } from "react";

/**
 * When a list row is chosen and its panel sits below the list (narrow
 * layout), brings the panel to the top of the view and focuses its heading.
 * Side by side, the panel is already in view and nothing moves.
 */
export function useRevealPanel(selectedId: string | undefined) {
  const panel = useRef<HTMLElement>(null);

  useEffect(() => {
    const element = panel.current;
    const list = element?.previousElementSibling;
    if (!selectedId || !element || !list) return;
    if (
      element.getBoundingClientRect().top < list.getBoundingClientRect().bottom
    )
      return;
    element.scrollIntoView({ block: "start" });
    element.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
  }, [selectedId]);

  return panel;
}

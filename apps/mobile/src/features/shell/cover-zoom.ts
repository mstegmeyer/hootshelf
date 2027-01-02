/**
 * Whether a cover grows into the page of its book. iOS can do it from 18 on;
 * reduced motion wants nothing to grow, and beside its list no page opens.
 */
export const zoomsCover = ({
  os,
  version,
  isStill,
  isBeside,
}: {
  os: string;
  /** As `Platform.Version` says it. */
  version: string | number;
  isStill: boolean;
  isBeside: boolean;
}) =>
  os === "ios" &&
  Number.parseInt(String(version), 10) >= 18 &&
  !isStill &&
  !isBeside;

/**
 * What a press on a cover that would grow does. iOS leaves the list touchable
 * while the page grows over it, where a second press would open a second page.
 */
export function coverPress({
  isFocused,
  hasPane,
}: {
  /** Whether the cover's screen is still the one in front. */
  isFocused: boolean;
  /** Whether books show beside their list now. */
  hasPane: boolean;
}) {
  if (!isFocused) return "ignore";
  return hasPane ? "beside" : "follow";
}

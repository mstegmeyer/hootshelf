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

import { useEffect, useRef } from "react";
import type { EngineProps } from "./engine-types.ts";

/** Android has no PDF reader: it says so at once. */
export function PdfEngine({ onError }: EngineProps) {
  const report = useRef(onError);
  useEffect(() => report.current(), []);
  return null;
}

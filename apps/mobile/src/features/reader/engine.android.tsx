import { useEffect, useRef } from "react";
import type { EngineProps } from "./engine-types.ts";

/** Android has no reader in this step: it says so at once. */
export function ReaderEngine({ onError }: EngineProps) {
  const report = useRef(onError);
  useEffect(() => report.current(), []);
  return null;
}

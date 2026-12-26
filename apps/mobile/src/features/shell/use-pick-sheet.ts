import { router } from "expo-router";
import { useEffect, useRef } from "react";
import { cancelPick, type PickRequest, startPick } from "./picker-handover.ts";

/** The routes of the sheets that are not as high as the screen. */
const lowSheets = { status: "/pick-status", shelf: "/pick-shelf" } as const;

/** Opens a picker's sheet; its answer is dropped once the opener is gone. */
export function usePickSheet() {
  const token = useRef<string | undefined>(undefined);
  useEffect(() => () => cancelPick(token.current), []);
  return (request: PickRequest) => {
    cancelPick(token.current);
    token.current = startPick(request);
    const pathname =
      request.kind === "status" || request.kind === "shelf"
        ? lowSheets[request.kind]
        : "/pick";
    router.push({ pathname, params: { request: token.current } });
  };
}

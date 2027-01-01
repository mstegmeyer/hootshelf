import { router } from "expo-router";
import { useEffect, useRef } from "react";
import { cancelPick, type PickRequest, startPick } from "./picker-handover.ts";

/** Opens a picker's sheet; its answer is dropped once the opener is gone. */
export function usePickSheet() {
  const token = useRef<string | undefined>(undefined);
  useEffect(() => () => cancelPick(token.current), []);
  return (request: PickRequest) => {
    cancelPick(token.current);
    token.current = startPick(request);
    // The only list that is not as high as the screen.
    const pathname = request.kind === "status" ? "/pick-status" : "/pick";
    router.push({ pathname, params: { request: token.current } });
  };
}

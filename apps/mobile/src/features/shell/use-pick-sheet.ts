import { router } from "expo-router";
import { useEffect, useRef } from "react";
import { cancelPick, type PickRequest, startPick } from "./picker-handover.ts";

/** Opens the `/pick` sheet; its answer is dropped once the opener is gone. */
export function usePickSheet() {
  const token = useRef<string | undefined>(undefined);
  useEffect(() => () => cancelPick(token.current), []);
  return (request: PickRequest) => {
    cancelPick(token.current);
    token.current = startPick(request);
    router.push({ pathname: "/pick", params: { request: token.current } });
  };
}

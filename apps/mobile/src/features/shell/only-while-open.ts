import { router } from "expo-router";
import { useEffect, useRef } from "react";

/**
 * Closes this screen, and does nothing once it is gone: a server's answer may
 * arrive after a sheet was swiped away, and `router.back()` would then close
 * the page under it.
 */
export function useCloseWhileOpen(close: () => void = () => router.back()) {
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  return () => {
    if (open.current) close();
  };
}

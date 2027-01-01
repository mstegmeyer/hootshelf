import { createContext, useContext, useEffect } from "react";

const PaneRoom = createContext<(room: string | null) => void>(() => {});

/** Goes around each of two panes, and hears which colour it has at its top. */
export const PaneRoomProvider = PaneRoom.Provider;

/**
 * Tells the page around a pane which colour it has at its top, or null for the
 * app's own ground. The system writes its clock over both panes in one colour,
 * so the strip under it is dark over both or over none.
 */
export function usePaneRoom(room: string | null) {
  const tell = useContext(PaneRoom);
  useEffect(() => {
    tell(room);
    return () => tell(null);
  }, [tell, room]);
}

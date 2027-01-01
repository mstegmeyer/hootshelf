import type { ComponentProps } from "react";
import { ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useMessageRoom } from "./message-room.ts";
import { useSheetBottom } from "./sheet.tsx";

/** The scrolled content of a page that covers the tab bar. */
export function PageScroll({
  contentContainerStyle,
  onScroll,
  ...props
}: ComponentProps<typeof ScrollView>) {
  const bottom = useSheetBottom();
  const { room, scroll } = useMessageRoom(
    useSafeAreaInsets().bottom,
    onScroll ?? undefined,
  );
  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={[
        contentContainerStyle,
        { paddingBottom: bottom + 32 + room },
      ]}
      {...props}
      {...scroll}
    />
  );
}

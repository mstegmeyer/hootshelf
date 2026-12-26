import type { ComponentProps } from "react";
import { ScrollView } from "react-native";
import { useSheetBottom } from "./sheet.tsx";

/** The scrolled content of a page that covers the tab bar. */
export function PageScroll({
  contentContainerStyle,
  ...props
}: ComponentProps<typeof ScrollView>) {
  const bottom = useSheetBottom();
  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={[
        contentContainerStyle,
        { paddingBottom: bottom + 32 },
      ]}
      {...props}
    />
  );
}

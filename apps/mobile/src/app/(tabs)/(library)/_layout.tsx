import { Stack } from "expo-router";
import { filterHeights } from "../../../features/library/filter-heights.ts";
import { TabStack } from "../../../features/shell/tab-stack.tsx";
import { useColors } from "../../../use-colors.ts";

export default function LibraryLayout() {
  const colors = useColors();
  return (
    <TabStack>
      <Stack.Screen
        name="books/[id]"
        options={{ title: "", headerLargeTitle: false }}
      />
      <Stack.Screen
        name="sort-and-filter"
        options={{
          presentation: "formSheet",
          // Its own header would overlap the sheet's content.
          headerShown: false,
          sheetGrabberVisible: true,
          sheetAllowedDetents: filterHeights,
          contentStyle: { backgroundColor: colors.surface },
        }}
      />
    </TabStack>
  );
}

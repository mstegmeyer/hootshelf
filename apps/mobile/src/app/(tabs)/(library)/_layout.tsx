import { Stack } from "expo-router";
import { ShowBooks } from "../../../features/library/sort-filter-sheet.tsx";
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
          sheetAllowedDetents: [0.7, 1],
          contentStyle: { backgroundColor: colors.surface },
          unstable_sheetFooter:
            process.env.EXPO_OS === "android" ? () => <ShowBooks /> : undefined,
        }}
      />
    </TabStack>
  );
}

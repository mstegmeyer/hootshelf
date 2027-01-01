import { Stack } from "expo-router";
import { TabStack } from "../../../features/shell/tab-stack.tsx";

// So that a book opened by a widget's link has the page to go back to.
export const unstable_settings = { anchor: "index" };

export default function TodayLayout() {
  return (
    <TabStack>
      {/* The page draws its own head, in the colour of the book. */}
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen
        name="books/[id]"
        options={{ title: "", headerLargeTitle: false }}
      />
    </TabStack>
  );
}

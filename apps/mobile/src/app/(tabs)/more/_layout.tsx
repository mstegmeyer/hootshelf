import { Stack } from "expo-router";
import { TabStack } from "../../../features/shell/tab-stack.tsx";

export default function MoreLayout() {
  return (
    <TabStack>
      <Stack.Screen
        name="household/books/[id]"
        options={{ title: "", headerLargeTitle: false }}
      />
    </TabStack>
  );
}

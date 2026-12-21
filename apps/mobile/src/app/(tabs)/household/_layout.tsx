import { Stack } from "expo-router";
import { TabStack } from "../../../features/shell/tab-stack.tsx";

export default function HouseholdLayout() {
  return (
    <TabStack>
      <Stack.Screen
        name="books/[id]"
        options={{ title: "", headerLargeTitle: false }}
      />
    </TabStack>
  );
}

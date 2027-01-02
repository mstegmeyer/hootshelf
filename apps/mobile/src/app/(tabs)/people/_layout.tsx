import { Stack } from "expo-router";
import { TabStack } from "../../../features/shell/tab-stack.tsx";

export default function PeopleLayout() {
  return (
    <TabStack>
      <Stack.Screen
        name="books/[id]"
        options={{ title: "", headerLargeTitle: false }}
      />
      <Stack.Screen name="contacts/[id]" options={{ title: "" }} />
      <Stack.Screen name="members/[id]" options={{ title: "" }} />
      <Stack.Screen name="wishlist" options={{ title: "" }} />
    </TabStack>
  );
}

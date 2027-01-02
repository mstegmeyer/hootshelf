import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import { TabStack } from "../../../features/shell/tab-stack.tsx";

export default function PeopleLayout() {
  const { t } = useTranslation("people");
  return (
    <TabStack>
      {/* What the way back from a book says. */}
      <Stack.Screen name="index" options={{ title: t("title") }} />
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

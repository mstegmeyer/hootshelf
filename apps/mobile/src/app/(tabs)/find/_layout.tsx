import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import { TabStack } from "../../../features/shell/tab-stack.tsx";

export default function FindLayout() {
  const { t } = useTranslation("common");
  return (
    <TabStack>
      {/* What the way back from a book says. */}
      <Stack.Screen name="index" options={{ title: t("nav.find") }} />
      <Stack.Screen
        name="books/[id]"
        options={{ title: "", headerLargeTitle: false }}
      />
    </TabStack>
  );
}

import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import { TabStack } from "../../../features/shell/tab-stack.tsx";

// So that a book opened by a widget's link has the page to go back to.
export const unstable_settings = { anchor: "index" };

export default function TodayLayout() {
  const { t } = useTranslation("common");
  return (
    <TabStack>
      {/* The page draws its own head, in the colour of the book. The title is
          what the way back from a book says. */}
      <Stack.Screen
        name="index"
        options={{ headerShown: false, title: t("nav.today") }}
      />
      <Stack.Screen
        name="books/[id]"
        options={{ title: "", headerLargeTitle: false }}
      />
    </TabStack>
  );
}

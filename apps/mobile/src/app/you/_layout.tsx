import { Stack } from "expo-router";
import { fonts } from "../../theme.ts";
import { useColors } from "../../use-colors.ts";

// A stack of its own: above a modal, a page of the root stack would open as
// another modal or behind it.
export default function YouLayout() {
  const colors = useColors();
  return (
    <Stack
      screenOptions={{
        headerBackButtonDisplayMode: "minimal",
        headerTitleStyle: { fontFamily: fonts.title, color: colors.ink },
        headerTintColor: colors.accent,
        headerStyle:
          process.env.EXPO_OS === "android"
            ? { backgroundColor: colors.ground }
            : undefined,
        contentStyle: { backgroundColor: colors.ground },
      }}
    >
      <Stack.Screen
        name="index"
        options={{
          // The page draws its own head. In a sheet, iOS places a title bar that
          // only comes with the next page too high until that page has arrived,
          // so an empty one is there from the start.
          headerShown: process.env.EXPO_OS === "ios",
          headerTransparent: true,
          title: "",
          contentStyle: { backgroundColor: colors.surface },
        }}
      />
    </Stack>
  );
}

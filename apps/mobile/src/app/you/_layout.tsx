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
          headerShown: false,
          contentStyle: { backgroundColor: colors.surface },
        }}
      />
    </Stack>
  );
}

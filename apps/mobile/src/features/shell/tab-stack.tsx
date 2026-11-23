import { Stack } from "expo-router";
import { colors, fonts } from "../../theme.ts";

/** The navigation stack inside each tab, with a large title. */
export function TabStack() {
  return (
    <Stack
      screenOptions={{
        headerLargeTitle: true,
        headerLargeTitleStyle: { fontFamily: fonts.title, color: colors.ink },
        headerTitleStyle: { fontFamily: fonts.title, color: colors.ink },
        headerTintColor: colors.accent,
        contentStyle: { backgroundColor: colors.ground },
      }}
    />
  );
}

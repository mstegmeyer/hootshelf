import { Stack } from "expo-router";
import type { ReactNode } from "react";
import { colors, fonts } from "../../theme.ts";

/**
 * The navigation stack inside each tab, with a large title. `children` are
 * the tab's `Stack.Screen` options that must be known before a screen opens.
 */
export function TabStack({ children }: { children?: ReactNode }) {
  return (
    <Stack
      screenOptions={{
        headerLargeTitle: true,
        headerLargeTitleStyle: { fontFamily: fonts.title, color: colors.ink },
        headerTitleStyle: { fontFamily: fonts.title, color: colors.ink },
        headerTintColor: colors.accent,
        contentStyle: { backgroundColor: colors.ground },
      }}
    >
      {children}
    </Stack>
  );
}

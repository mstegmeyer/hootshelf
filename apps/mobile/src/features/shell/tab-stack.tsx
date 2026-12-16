import { Stack } from "expo-router";
import type { ReactNode } from "react";
import { fonts } from "../../theme.ts";
import { useColors } from "../../use-colors.ts";
import { useAccountMenu } from "../sync/account-menu.tsx";

/**
 * The navigation stack inside each tab, with a large title and the avatar
 * button on the tab's first screen. `children` are the tab's `Stack.Screen`
 * options that must be known before a screen opens. A first screen with
 * buttons of its own replaces the toolbar, so it puts `useAccountMenu()`
 * among them.
 */
export function TabStack({ children }: { children?: ReactNode }) {
  const colors = useColors();
  const accountMenu = useAccountMenu();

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
      <Stack.Screen name="index">
        {/* Android draws the menu itself, which the toolbar must not read. */}
        <Stack.Toolbar
          placement="right"
          asChild={process.env.EXPO_OS === "android"}
        >
          {accountMenu}
        </Stack.Toolbar>
      </Stack.Screen>
      {children}
    </Stack>
  );
}

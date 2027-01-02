import { Stack } from "expo-router";
import type { ReactNode } from "react";
import { fonts } from "../../theme.ts";
import { useColors } from "../../use-colors.ts";
import { sideSpace, TabSides, useHeaderEdge } from "./side-space.tsx";

/**
 * The navigation stack inside each tab, with large titles. `children` are the
 * tab's `Stack.Screen` options that must be known before a screen opens.
 */
export function TabStack({ children }: { children?: ReactNode }) {
  return (
    <TabSides>
      <Pages>{children}</Pages>
    </TabSides>
  );
}

function Pages({ children }: { children?: ReactNode }) {
  const colors = useColors();
  const headerEdge = useHeaderEdge();

  return (
    <Stack
      screenLayout={sideSpace}
      screenOptions={{
        headerLargeTitle: true,
        headerLargeTitleStyle: { fontFamily: fonts.title, color: colors.ink },
        headerTitleStyle: { fontFamily: fonts.title, color: colors.ink },
        headerTintColor: colors.accent,
        contentStyle: { backgroundColor: colors.surface },
        ...headerEdge,
      }}
    >
      {children}
    </Stack>
  );
}

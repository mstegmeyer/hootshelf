import "../i18n.ts";
import { Stack } from "expo-router";
import { isSignedIn, useSession } from "../features/session/session.ts";
import { colors, fonts } from "../theme.ts";

// The sheets that change something draw their own title, as the boards show.
const changeSheet = {
  presentation: "formSheet",
  headerShown: false,
  sheetGrabberVisible: true,
  sheetAllowedDetents: "fitToContents",
  contentStyle: { backgroundColor: colors.surface },
} as const;

export default function RootLayout() {
  const signedIn = isSignedIn(useSession());

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen
          name="not-sent"
          options={{
            presentation: "modal",
            headerShown: true,
            headerTitleStyle: { fontFamily: fonts.title, color: colors.ink },
            headerTintColor: colors.accent,
            contentStyle: { backgroundColor: colors.ground },
          }}
        />
        <Stack.Screen name="progress" options={changeSheet} />
        <Stack.Screen name="finish-date" options={changeSheet} />
        <Stack.Screen name="lend" options={changeSheet} />
        <Stack.Screen name="return" options={changeSheet} />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="connect" />
      </Stack.Protected>
    </Stack>
  );
}

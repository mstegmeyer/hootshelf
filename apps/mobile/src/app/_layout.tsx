import "../i18n.ts";
import { Stack } from "expo-router";
import { isSignedIn, useSession } from "../features/session/session.ts";
import { colors, fonts } from "../theme.ts";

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
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="connect" />
      </Stack.Protected>
    </Stack>
  );
}

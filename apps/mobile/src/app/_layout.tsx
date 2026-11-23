import "../i18n.ts";
import { Stack } from "expo-router";
import { isSignedIn, useSession } from "../features/session/session.ts";

export default function RootLayout() {
  const signedIn = isSignedIn(useSession());

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="(tabs)" />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="connect" />
      </Stack.Protected>
    </Stack>
  );
}

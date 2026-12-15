import "../i18n.ts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { Appearance, StatusBar } from "react-native";
import {
  isSignedIn,
  onSessionReset,
  useSession,
} from "../features/session/session.ts";
import { ActionMenuHost } from "../features/shell/action-menu-host";
import { colors, fonts } from "../theme.ts";

// The app is light only; the iOS Info.plist leaves the device's appearance
// visible to the reader's "Automatic" theme (see `app.config.ts`).
Appearance.setColorScheme("light");

// The sheets that change something draw their own title, as the boards show.
const changeSheet = {
  presentation: "formSheet",
  headerShown: false,
  sheetGrabberVisible: true,
  sheetAllowedDetents: "fitToContents",
  contentStyle: { backgroundColor: colors.surface },
} as const;

// The reader's sheets colour themselves after the reader's theme.
const readerSheet = {
  presentation: "formSheet",
  headerShown: false,
  sheetGrabberVisible: true,
  sheetAllowedDetents: [0.6, 1] as number[],
} as const;

// Sheets with a navigation bar of their own, for its title and buttons.
const modal = {
  presentation: "modal",
  headerShown: true,
  headerTitleStyle: { fontFamily: fonts.title, color: colors.ink },
  headerTintColor: colors.accent,
  contentStyle: { backgroundColor: colors.ground },
} as const;

// The full audiobook player: a sheet as high as its controls, swiped down to
// hide; the mini player's stop button is what ends listening.
const playerSheet = {
  presentation: "formSheet",
  headerShown: false,
  sheetGrabberVisible: true,
  sheetAllowedDetents: "fitToContents",
  contentStyle: { backgroundColor: colors.surface },
} as const;

// Management screens pushed over the tabs, with a large title as the tabs have.
const screen = {
  headerShown: true,
  headerLargeTitle: true,
  // The previous screen is the group "(tabs)", whose name would show.
  headerBackButtonDisplayMode: "minimal",
  headerLargeTitleStyle: { fontFamily: fonts.title, color: colors.ink },
  headerTitleStyle: { fontFamily: fonts.title, color: colors.ink },
  headerTintColor: colors.accent,
  contentStyle: { backgroundColor: colors.ground },
} as const;

const queryClient = new QueryClient();
// Answers fetched for the person leaving must not show for the next one.
onSessionReset(() => queryClient.clear());

export default function RootLayout() {
  const signedIn = isSignedIn(useSession());

  return (
    <QueryClientProvider client={queryClient}>
      {/* Android draws the status bar's clock and icons in white unless told
          that the ground behind them is light. */}
      {process.env.EXPO_OS === "android" && (
        <StatusBar barStyle="dark-content" />
      )}
      <ActionMenuHost />
      <Stack
        screenOptions={{
          headerShown: false,
          // "Automatic" would follow the device, which may be dark.
          statusBarStyle: "dark",
        }}
      >
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="not-sent" options={modal} />
          <Stack.Screen name="progress" options={changeSheet} />
          <Stack.Screen name="finish-date" options={changeSheet} />
          <Stack.Screen name="review-note" options={changeSheet} />
          <Stack.Screen name="lend" options={changeSheet} />
          <Stack.Screen name="return" options={changeSheet} />
          <Stack.Screen name="edit-loan" options={changeSheet} />
          <Stack.Screen name="person" options={changeSheet} />
          <Stack.Screen
            name="lend-book"
            options={{
              ...modal,
              contentStyle: { backgroundColor: colors.surface },
            }}
          />
          <Stack.Screen
            name="scan"
            // The scanner is dark, with or without the camera.
            options={{
              presentation: "fullScreenModal",
              statusBarStyle: "light",
            }}
          />
          <Stack.Screen
            name="read"
            options={{
              presentation: "fullScreenModal",
              autoHideHomeIndicator: true,
            }}
          />
          <Stack.Screen name="player" options={playerSheet} />
          <Stack.Screen
            name="player-chapters"
            options={{
              ...readerSheet,
              contentStyle: { backgroundColor: colors.surface },
            }}
          />
          <Stack.Screen
            name="player-speed"
            options={{
              ...readerSheet,
              sheetAllowedDetents: "fitToContents",
              contentStyle: { backgroundColor: colors.surface },
            }}
          />
          <Stack.Screen name="reader-contents" options={readerSheet} />
          <Stack.Screen name="reader-search" options={readerSheet} />
          <Stack.Screen
            name="reader-look"
            options={{ ...readerSheet, sheetAllowedDetents: "fitToContents" }}
          />
          <Stack.Screen
            name="add-book"
            options={{
              ...modal,
              contentStyle: { backgroundColor: colors.surface },
            }}
          />
          <Stack.Screen name="to-add" options={modal} />
          <Stack.Screen
            name="confirm-to-add"
            options={{
              ...modal,
              contentStyle: { backgroundColor: colors.surface },
            }}
          />
          <Stack.Screen
            name="edit-book"
            options={{
              ...modal,
              contentStyle: { backgroundColor: colors.surface },
            }}
          />
          <Stack.Screen name="add-copy" options={changeSheet} />
          <Stack.Screen name="move-copy" options={changeSheet} />
          <Stack.Screen name="start-date" options={changeSheet} />
          <Stack.Screen
            name="statistics-finished"
            options={{
              ...readerSheet,
              contentStyle: { backgroundColor: colors.surface },
            }}
          />
          <Stack.Screen name="locations" options={screen} />
          <Stack.Screen name="location" options={changeSheet} />
          <Stack.Screen name="delete-location" options={changeSheet} />
          <Stack.Screen name="move-location-books" options={changeSheet} />
          <Stack.Screen name="genres" options={screen} />
          <Stack.Screen name="downloads" options={screen} />
          <Stack.Screen name="genre" options={changeSheet} />
          <Stack.Screen name="account" options={screen} />
          <Stack.Screen name="support" options={screen} />
          <Stack.Screen name="users" options={screen} />
          <Stack.Screen name="user" options={changeSheet} />
          <Stack.Screen name="reset-password" options={changeSheet} />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="connect" />
        </Stack.Protected>
      </Stack>
    </QueryClientProvider>
  );
}

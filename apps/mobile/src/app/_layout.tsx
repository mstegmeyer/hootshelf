import { useEffect } from "react";
import "../i18n.ts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  DarkTheme,
  DefaultTheme,
  Stack,
  type Theme,
  ThemeProvider,
} from "expo-router";
import { StatusBar } from "react-native";
import { useTabBarsHeight } from "../features/player/mini-player.tsx";
import { useQuickActionsSync } from "../features/quick-actions/quick-actions.ts";
import {
  isSignedIn,
  onSessionReset,
  useSession,
} from "../features/session/session.ts";
import { ActionMenuHost } from "../features/shell/action-menu-host";
import { sideSpace, useHeaderEdge } from "../features/shell/side-space.tsx";
import { SnackbarHost } from "../features/shell/snackbar.tsx";
import { syncWidget } from "../features/widget/widget.ts";
import { darkColors, fonts } from "../theme.ts";
import { themed, useIsDark, useThemed } from "../use-colors.ts";

// The reader's sheets colour themselves after the reader's theme.
const readerSheet = {
  presentation: "formSheet",
  headerShown: false,
  sheetGrabberVisible: true,
  sheetAllowedDetents: [0.6, 1] as number[],
} as const;

const themedOptions = themed(
  (colors) =>
    ({
      // What navigation draws without options of its own, such as Android's
      // headers and the ground behind screens.
      navigation: {
        ...(colors === darkColors ? DarkTheme : DefaultTheme),
        colors: {
          primary: colors.accent,
          background: colors.ground,
          card: colors.ground,
          text: colors.ink,
          border: colors.border,
          notification: colors.danger,
        },
      } satisfies Theme,
      // The sheets that change something draw their own title, as the boards show.
      changeSheet: {
        presentation: "formSheet",
        headerShown: false,
        sheetGrabberVisible: true,
        sheetAllowedDetents: "fitToContents",
        contentStyle: { backgroundColor: colors.surface },
      },
      // A list to choose from, which needs the sheet's full height.
      pickSheet: {
        presentation: "formSheet",
        headerShown: false,
        sheetGrabberVisible: true,
        sheetAllowedDetents: [1] as number[],
        contentStyle: { backgroundColor: colors.surface },
      },
      // Sheets with a navigation bar of their own, for its title and buttons.
      modal: {
        presentation: "modal",
        headerShown: true,
        headerTitleStyle: { fontFamily: fonts.title, color: colors.ink },
        headerTintColor: colors.accent,
        contentStyle: { backgroundColor: colors.ground },
      },
      // The full audiobook player: a sheet as high as its controls, swiped down to
      // hide; the mini player's stop button is what ends listening.
      playerSheet: {
        presentation: "formSheet",
        headerShown: false,
        sheetGrabberVisible: true,
        sheetAllowedDetents: "fitToContents",
        contentStyle: { backgroundColor: colors.surface },
      },
      // Management screens pushed over the tabs, with a large title as the tabs
      // have.
      screen: {
        headerShown: true,
        headerLargeTitle: true,
        // The previous screen is the group "(tabs)", whose name would show.
        headerBackButtonDisplayMode: "minimal",
        headerLargeTitleStyle: { fontFamily: fonts.title, color: colors.ink },
        headerTitleStyle: { fontFamily: fonts.title, color: colors.ink },
        headerTintColor: colors.accent,
        contentStyle: { backgroundColor: colors.ground },
      },
      surface: { backgroundColor: colors.surface },
    }) as const,
);

const queryClient = new QueryClient();
// Answers fetched for the person leaving must not show for the next one.
onSessionReset(() => queryClient.clear());

// Keeps the tabs behind modals opened directly via `hootshelf://` links on a
// cold start (such as home-screen quick actions).
export const unstable_settings = {
  anchor: "(tabs)",
};

export default function RootLayout() {
  const signedIn = isSignedIn(useSession());
  useQuickActionsSync(signedIn);
  // On launch, so that the widget follows an update of the app or its
  // language and is empty while signed out; signing in and out reach it
  // through the session.
  useEffect(() => {
    syncWidget();
  }, []);
  const dark = useIsDark();
  const headerEdge = useHeaderEdge();
  const {
    navigation,
    changeSheet,
    pickSheet,
    modal,
    playerSheet,
    screen,
    surface,
  } = useThemed(themedOptions);

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider value={navigation}>
        {/* Android draws the status bar's clock and icons in white unless told
          what the ground behind them is. */}
        {process.env.EXPO_OS === "android" && (
          <StatusBar barStyle={dark ? "light-content" : "dark-content"} />
        )}
        <ActionMenuHost />
        <Stack
          screenLayout={sideSpace}
          screenOptions={{
            headerShown: false,
            statusBarStyle: dark ? "light" : "dark",
            ...headerEdge,
          }}
        >
          <Stack.Protected guard={signedIn}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="not-sent" options={modal} />
            <Stack.Screen name="progress" options={changeSheet} />
            <Stack.Screen name="pick" options={pickSheet} />
            <Stack.Screen name="pick-status" options={changeSheet} />
            <Stack.Screen
              name="pick-shelf"
              options={{ ...pickSheet, sheetAllowedDetents: [0.6, 1] }}
            />
            <Stack.Screen name="finish-date" options={changeSheet} />
            <Stack.Screen name="read-format" options={changeSheet} />
            <Stack.Screen name="edit-reading" options={changeSheet} />
            <Stack.Screen name="mark-note" options={changeSheet} />
            <Stack.Screen name="highlight" options={changeSheet} />
            <Stack.Screen
              name="shared-highlights"
              options={{ ...modal, contentStyle: surface }}
            />
            <Stack.Screen
              name="book-marks"
              options={{ ...modal, contentStyle: surface }}
            />
            <Stack.Screen name="reading-goal" options={changeSheet} />
            <Stack.Screen name="share-wishlist" options={changeSheet} />
            <Stack.Screen name="lend" options={changeSheet} />
            <Stack.Screen name="return" options={changeSheet} />
            <Stack.Screen name="edit-loan" options={changeSheet} />
            <Stack.Screen name="person" options={changeSheet} />
            <Stack.Screen
              name="lend-book"
              options={{
                ...modal,
                contentStyle: surface,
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
              name="shelf-scan"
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
                contentStyle: surface,
              }}
            />
            <Stack.Screen
              name="player-speed"
              options={{
                ...readerSheet,
                sheetAllowedDetents: "fitToContents",
                contentStyle: surface,
              }}
            />
            <Stack.Screen name="player-sleep" options={changeSheet} />
            <Stack.Screen name="search-lines" options={pickSheet} />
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
                contentStyle: surface,
              }}
            />
            <Stack.Screen
              name="share"
              options={{
                ...modal,
                contentStyle: surface,
              }}
            />
            <Stack.Screen name="to-add" options={modal} />
            <Stack.Screen
              name="confirm-to-add"
              options={{
                ...modal,
                contentStyle: surface,
              }}
            />
            <Stack.Screen
              name="edit-book"
              options={{
                ...modal,
                contentStyle: surface,
              }}
            />
            <Stack.Screen
              name="choose-cover"
              options={{
                ...modal,
                contentStyle: surface,
              }}
            />
            <Stack.Screen name="add-copy" options={changeSheet} />
            <Stack.Screen name="move-copy" options={changeSheet} />
            <Stack.Screen name="start-date" options={changeSheet} />
            <Stack.Screen
              name="statistics-books"
              options={{
                ...readerSheet,
                contentStyle: surface,
              }}
            />
            <Stack.Screen name="locations" options={screen} />
            <Stack.Screen
              name="shelf-check"
              options={{
                ...screen,
                headerLargeTitle: false,
                // The list's headings would stick behind a see-through one.
                headerTransparent: false,
              }}
            />
            <Stack.Screen name="start-check" options={changeSheet} />
            <Stack.Screen name="location" options={changeSheet} />
            <Stack.Screen name="delete-location" options={changeSheet} />
            <Stack.Screen name="move-location-books" options={changeSheet} />
            <Stack.Screen name="genres" options={screen} />
            <Stack.Screen name="downloads" options={screen} />
            <Stack.Screen name="listening" options={screen} />
            <Stack.Screen name="notifications" options={screen} />
            <Stack.Screen name="server" options={screen} />
            <Stack.Screen name="genre" options={changeSheet} />
            <Stack.Screen name="account" options={screen} />
            <Stack.Screen name="support" options={screen} />
            <Stack.Screen name="open-source" options={screen} />
            <Stack.Screen name="license" options={screen} />
            <Stack.Screen name="users" options={screen} />
            <Stack.Screen name="user" options={changeSheet} />
            <Stack.Screen name="reset-password" options={changeSheet} />
          </Stack.Protected>
          <Stack.Protected guard={!signedIn}>
            <Stack.Screen name="connect" />
          </Stack.Protected>
        </Stack>
        {signedIn && <Messages />}
      </ThemeProvider>
    </QueryClientProvider>
  );
}

/** Of its own, so that only this is drawn again when the mini player comes. */
function Messages() {
  return <SnackbarHost bottom={useTabBarsHeight()} />;
}

import type { ReactNode, Ref } from "react";
import {
  ScrollView,
  type ScrollViewInstance,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import {
  SafeAreaInsetsContext,
  SafeAreaProvider,
} from "react-native-safe-area-context";
import { useSheetBottom } from "./sheet.tsx";

/**
 * The content of a sheet that has a navigation bar and text fields.
 *
 * Inset by the sheet's own safe area, title bar included, rather than with
 * contentInsetAdjustmentBehavior: automaticallyAdjustKeyboardInsets knows only
 * contentInset, and would scroll the content under the title bar whenever the
 * keyboard's frame changes, which iOS also reports as the app comes back to
 * the front.
 */
export function ModalScroll({
  ref,
  contentContainerStyle,
  children,
}: {
  ref?: Ref<ScrollViewInstance>;
  contentContainerStyle: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const bottom = useSheetBottom();
  return (
    <SafeAreaProvider>
      <SafeAreaInsetsContext.Consumer>
        {(insets) =>
          insets && (
            <ScrollView
              ref={ref}
              contentInset={{ top: insets.top, bottom: insets.bottom }}
              contentOffset={{ x: 0, y: -insets.top }}
              contentContainerStyle={[
                contentContainerStyle,
                { paddingBottom: bottom + 32 },
              ]}
              automaticallyAdjustKeyboardInsets
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="interactive"
            >
              {children}
            </ScrollView>
          )
        }
      </SafeAreaInsetsContext.Consumer>
    </SafeAreaProvider>
  );
}

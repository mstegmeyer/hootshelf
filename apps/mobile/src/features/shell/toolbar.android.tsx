import { Stack } from "expo-router";
import { type AndroidSymbol, SymbolView } from "expo-symbols";
import {
  Children,
  type ComponentProps,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { type MenuItem, presentMenu } from "./action-menu-host.android.tsx";

/** The Material symbols for the SF Symbols the screens name. */
const symbols: Record<string, AndroidSymbol> = {
  plus: "add",
  magnifyingglass: "search",
  "square.and.arrow.up": "upload",
  "barcode.viewfinder": "barcode_scanner",
  "square.and.pencil": "edit",
  calendar: "calendar_month",
  ellipsis: "more_vert",
  pencil: "edit",
  "person.badge.plus": "person_add",
};

const symbolFor = (icon: unknown) =>
  typeof icon === "string" ? symbols[icon] : undefined;

type ButtonProps = ComponentProps<typeof Stack.Toolbar.Button>;
type MenuProps = ComponentProps<typeof Stack.Toolbar.Menu>;
type MenuActionProps = ComponentProps<typeof Stack.Toolbar.MenuAction>;

// Like the iOS toolbar, which reads the props of its children, this only
// carries them: a menu action is drawn by the menu around it.
function MenuAction(_: MenuActionProps) {
  return null;
}

const isElementOf = <P,>(
  child: ReactNode,
  type: (props: P) => ReactNode,
): child is ReactElement<P> => isValidElement(child) && child.type === type;

function Button({
  icon,
  accessibilityLabel,
  accessibilityHint,
  variant,
  hidden,
  disabled,
  tintColor,
  onPress,
  children,
}: ButtonProps) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  if (hidden) return null;
  const symbol = symbolFor(icon);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.button, disabled && styles.disabled]}
    >
      {symbol ? (
        <SymbolView
          name={{ android: symbol }}
          size={24}
          tintColor={tintColor ?? colors.accent}
        />
      ) : (
        <Text style={[styles.label, variant === "done" && styles.done]}>
          {children}
        </Text>
      )}
    </Pressable>
  );
}

function ToolbarView({
  hidden,
  children,
}: {
  hidden?: boolean;
  children?: ReactNode;
}) {
  const styles = useThemed(themedStyles);
  return hidden ? null : <View style={styles.button}>{children}</View>;
}

function itemsOf(children: ReactNode): MenuItem[] {
  return Children.toArray(children).flatMap((child) => {
    if (!isElementOf(child, MenuAction)) return [];
    const { children: label, icon, isOn, onPress, ...item } = child.props;
    return {
      ...item,
      label: String(label),
      checked: isOn,
      icon: isOn ? "check" : symbolFor(icon),
      onPress: onPress ?? (() => {}),
    };
  });
}

function Menu({
  icon,
  accessibilityLabel,
  accessibilityHint,
  children,
}: MenuProps) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const symbol = symbolFor(icon);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      onPress={() => presentMenu({ items: itemsOf(children) })}
      style={styles.button}
    >
      {symbol && (
        <SymbolView
          name={{ android: symbol }}
          size={24}
          tintColor={colors.accent}
        />
      )}
    </Pressable>
  );
}

function ToolbarBar({
  placement,
  children,
}: Pick<ComponentProps<typeof Stack.Toolbar>, "placement" | "children">) {
  const styles = useThemed(themedStyles);
  return (
    <Stack.Toolbar asChild placement={placement}>
      <View style={styles.bar}>{children}</View>
    </Stack.Toolbar>
  );
}

/** The buttons and menus in a navigation bar, drawn by the app instead of expo-router, whose Android toolbar needs @expo/ui and draws no text. */
export const Toolbar = Object.assign(ToolbarBar, {
  Button,
  Menu,
  MenuAction,
  View: ToolbarView,
}) as unknown as typeof Stack.Toolbar;

const themedStyles = themed((colors) =>
  StyleSheet.create({
    bar: { flexDirection: "row", alignItems: "center" },
    button: {
      minWidth: 48,
      minHeight: 48,
      paddingHorizontal: 8,
      alignItems: "center",
      justifyContent: "center",
    },
    disabled: { opacity: 0.4 },
    label: { fontSize: 16, fontWeight: "500", color: colors.accent },
    done: { fontWeight: "700" },
  }),
);

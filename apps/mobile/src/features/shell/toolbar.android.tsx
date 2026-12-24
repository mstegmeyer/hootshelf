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
  "line.3.horizontal.decrease": "filter_list",
  "person.crop.circle": "account_circle",
  "wifi.slash": "wifi_off",
  "arrow.clockwise": "refresh",
  "clock.arrow.circlepath": "schedule",
  "exclamationmark.triangle": "warning",
  "exclamationmark.arrow.triangle.2.circlepath": "sync_problem",
  "barcode.viewfinder": "barcode_scanner",
  "arrow.down.circle": "arrow_circle_down",
  "tray.and.arrow.down": "download",
  "mappin.and.ellipse": "location_on",
  tag: "sell",
  "person.2": "group",
  "rectangle.portrait.and.arrow.right": "logout",
  heart: "favorite",
};

const symbolFor = (icon: unknown) =>
  typeof icon === "string" ? symbols[icon] : undefined;

type ButtonProps = ComponentProps<typeof Stack.Toolbar.Button>;
type MenuProps = ComponentProps<typeof Stack.Toolbar.Menu>;
type MenuActionProps = ComponentProps<typeof Stack.Toolbar.MenuAction>;
type BadgeProps = ComponentProps<typeof Stack.Toolbar.Badge>;

// Like the iOS toolbar, which reads the props of its children, these only
// carry them: a badge or a menu action is drawn by the button or menu around it.
function Badge(_: BadgeProps) {
  return null;
}
function MenuAction(_: MenuActionProps) {
  return null;
}

const isElementOf = <P,>(
  child: ReactNode,
  type: (props: P) => ReactNode,
): child is ReactElement<P> => isValidElement(child) && child.type === type;

const badgeOf = (children: ReactNode) =>
  Children.toArray(children).find((child) => isElementOf(child, Badge)) as
    | ReactElement<BadgeProps>
    | undefined;

function BadgeDot({ badge }: { badge: ReactElement<BadgeProps> }) {
  const styles = useThemed(themedStyles);
  return (
    <View
      style={[styles.dot, badge.props.style as object]}
      importantForAccessibility="no-hide-descendants"
    />
  );
}

function Button({
  icon,
  accessibilityLabel,
  accessibilityHint,
  variant,
  hidden,
  disabled,
  onPress,
  children,
}: ButtonProps) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  if (hidden) return null;
  const symbol = symbolFor(icon);
  const badge = badgeOf(children);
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
          tintColor={colors.accent}
        />
      ) : (
        <Text style={[styles.label, variant === "done" && styles.done]}>
          {children}
        </Text>
      )}
      {badge && <BadgeDot badge={badge} />}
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

function itemsOf(children: ReactNode, separated = false): MenuItem[] {
  return Children.toArray(children).flatMap((child, index) => {
    if (isElementOf(child, MenuAction)) {
      const { children: label, icon, onPress, ...item } = child.props;
      return {
        ...item,
        label: String(label),
        icon: symbolFor(icon),
        separated: separated && index === 0,
        onPress: onPress ?? (() => {}),
      };
    }
    if (isElementOf(child, Menu)) {
      return itemsOf(child.props.children, index > 0 || separated);
    }
    return [];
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
  const badge = badgeOf(children);
  const title = Children.toArray(children).flatMap((child) =>
    isElementOf(child, Menu) && child.props.title ? [child.props.title] : [],
  )[0];
  const items = itemsOf(children);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      onPress={() => presentMenu({ title, items })}
      style={styles.button}
    >
      {symbol && (
        <SymbolView
          name={{ android: symbol }}
          size={symbol === "account_circle" ? 28 : 24}
          tintColor={colors.accent}
        />
      )}
      {badge && <BadgeDot badge={badge} />}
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
  Badge,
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
    dot: {
      position: "absolute",
      top: 10,
      right: 10,
      width: 10,
      height: 10,
      borderRadius: 5,
      borderWidth: 1.5,
      borderColor: colors.ground,
    },
  }),
);

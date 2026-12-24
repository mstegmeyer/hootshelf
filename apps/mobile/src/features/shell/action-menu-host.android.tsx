import { type AndroidSymbol, SymbolView } from "expo-symbols";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import type { MenuAction } from "./action-menu.ts";

export type MenuItem = MenuAction & {
  subtitle?: string;
  icon?: AndroidSymbol;
};

type Menu = {
  title?: string;
  message?: string;
  items: MenuItem[];
  onCancel?: () => void;
};

let show: ((menu: Menu) => void) | undefined;

export function presentMenu(menu: Menu) {
  show?.(menu);
}

/**
 * The dialog Android shows for a list of choices: the menu is presented from
 * anywhere through `presentMenu`, so this is mounted once, at the root.
 */
export function ActionMenuHost() {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("common");
  const [menu, setMenu] = useState<Menu>();
  useEffect(() => {
    show = setMenu;
    return () => {
      show = undefined;
    };
  }, []);

  const cancel = () => {
    setMenu(undefined);
    menu?.onCancel?.();
  };
  const choose = (item: MenuItem) => {
    setMenu(undefined);
    item.onPress();
  };

  return (
    <Modal
      visible={menu !== undefined}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={cancel}
    >
      <Pressable
        style={styles.backdrop}
        onPress={cancel}
        accessible={false}
        importantForAccessibility="no"
      >
        {/* A press on the card must not reach the backdrop. */}
        <Pressable style={styles.card} accessible={false}>
          {menu?.title && (
            <Text style={styles.title} accessibilityRole="header">
              {menu.title}
            </Text>
          )}
          {menu?.message && <Text style={styles.message}>{menu.message}</Text>}
          <ScrollView>
            {menu?.items.map((item) => (
              <Pressable
                key={item.label}
                accessibilityRole="menuitem"
                accessibilityState={{
                  disabled: item.disabled,
                  checked: item.checked,
                }}
                disabled={item.disabled}
                onPress={() => choose(item)}
                style={({ pressed }) => [
                  styles.item,
                  item.separated && styles.separated,
                  item.disabled && styles.disabled,
                  pressed && styles.pressed,
                ]}
              >
                {item.checked === false && <View style={styles.noCheck} />}
                {item.icon && (
                  <SymbolView
                    name={{ android: item.icon }}
                    size={22}
                    tintColor={item.destructive ? colors.danger : colors.inkNav}
                  />
                )}
                <View style={styles.itemText}>
                  <Text
                    style={[
                      styles.itemLabel,
                      item.destructive && styles.destructive,
                    ]}
                  >
                    {item.label}
                  </Text>
                  {item.subtitle && (
                    <Text style={styles.subtitle}>{item.subtitle}</Text>
                  )}
                </View>
              </Pressable>
            ))}
          </ScrollView>
          <Pressable
            accessibilityRole="button"
            onPress={cancel}
            style={styles.cancel}
          >
            <Text style={styles.cancelLabel}>{t("form.cancel")}</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      justifyContent: "center",
      padding: 24,
      backgroundColor: "rgba(0,0,0,0.32)",
    },
    card: {
      width: "100%",
      maxWidth: 560,
      alignSelf: "center",
      maxHeight: "80%",
      paddingTop: 24,
      paddingBottom: 12,
      borderRadius: 28,
      backgroundColor: colors.surface,
    },
    title: {
      paddingHorizontal: 24,
      paddingBottom: 12,
      fontSize: 22,
      lineHeight: 28,
      color: colors.ink,
    },
    message: {
      paddingHorizontal: 24,
      paddingBottom: 12,
      fontSize: 14,
      lineHeight: 20,
      color: colors.inkMuted,
    },
    item: {
      flexDirection: "row",
      alignItems: "center",
      gap: 16,
      minHeight: 56,
      paddingHorizontal: 24,
      paddingVertical: 8,
    },
    separated: { borderTopWidth: 1, borderTopColor: colors.border },
    disabled: { opacity: 0.6 },
    noCheck: { width: 22 },
    pressed: { backgroundColor: colors.sidebar },
    itemText: { flex: 1 },
    itemLabel: { fontSize: 16, lineHeight: 24, color: colors.ink },
    destructive: { color: colors.danger },
    subtitle: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
    cancel: {
      alignSelf: "flex-end",
      minHeight: 48,
      marginRight: 12,
      paddingHorizontal: 12,
      justifyContent: "center",
    },
    cancelLabel: { fontSize: 14, fontWeight: "500", color: colors.accent },
  }),
);

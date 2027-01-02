import DateTimePicker from "@react-native-community/datetimepicker";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { calendarTint } from "../../theme.ts";
import { useIsDark } from "../../use-colors.ts";

/**
 * The calendar of iOS, unfolded in a page; Android has a dialog. It takes no
 * other width than its own, so where there is less room it is drawn smaller.
 */
export function Calendar({
  isOnRoom = false,
  ...picker
}: {
  mode: "date";
  value: Date;
  minimumDate?: Date;
  maximumDate?: Date;
  onValueChange: (event: unknown, date: Date) => void;
  /** It stands on a book's room, which is dark. */
  isOnRoom?: boolean;
}) {
  const { i18n } = useTranslation();
  const isDark = useIsDark();
  const [room, setRoom] = useState(0);
  const [own, setOwn] = useState({ width: 0, height: 0 });
  const scale = room && own.width ? Math.min(1, room / own.width) : 1;
  return (
    <View
      onLayout={({ nativeEvent }) => setRoom(nativeEvent.layout.width)}
      style={styles.room}
    >
      <DateTimePicker
        {...picker}
        display="inline"
        locale={i18n.resolvedLanguage}
        themeVariant={isOnRoom ? "dark" : undefined}
        accentColor={calendarTint(isOnRoom || isDark)}
        onLayout={({ nativeEvent: { layout } }) =>
          setOwn({ width: layout.width, height: layout.height })
        }
        style={{
          transform: [{ scale }],
          marginVertical: ((scale - 1) * own.height) / 2,
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // Its days keep this distance from its edges, and so line up with the page.
  room: { alignSelf: "stretch", alignItems: "center", marginHorizontal: -11 },
});

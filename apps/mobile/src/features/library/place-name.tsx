import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AppState,
  StyleSheet,
  TextInput,
  type TextInputInstance,
  View,
} from "react-native";
import { listLocations } from "../../data/locations.ts";
import { localDb } from "../../local-db.ts";
import { corners } from "../../theme.ts";
import { themed, useColors, useThemed } from "../../use-colors.ts";
import { useLocationError } from "../locations/location-error.ts";
import { addPlace, changePlace } from "../locations/place-changes.ts";
import { placeNamed } from "../locations/targets.ts";
import { errorCode } from "../server/call.ts";
import { RowButton } from "../shell/form-controls.tsx";
import { pageMargin } from "../shell/layout.ts";
import { RefusalText } from "../shell/sheet.tsx";
import { useServerReachable } from "../sync/refresh.ts";
import { showShelfAt } from "./library-view.ts";

/** A place's name as a field where it stands, saved with Return or on leaving. */
export function PlaceName({
  locationId,
  name,
  onDone,
}: {
  locationId: string;
  name: string;
  onDone: () => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("locations");
  const locationError = useLocationError();
  const [value, setValue] = useState(name);
  const input = useRef<TextInputInstance>(null);
  // Android's menu is a window of its own, and a field that takes the focus
  // while that window is still there gets no keyboard: it waits for the app's
  // window to be back, and does not wait for that forever.
  useEffect(() => {
    if (process.env.EXPO_OS !== "android") return;
    const focus = () => input.current?.focus();
    const back = AppState.addEventListener("focus", focus);
    const late = setTimeout(focus, 500);
    return () => {
      back.remove();
      clearTimeout(late);
    };
  }, []);
  const save = useMutation({
    mutationFn: (next: string) => changePlace(locationId, { name: next }),
    onSuccess: onDone,
    // Or nothing would let go of the field again. Not out of another field,
    // which the person may be typing in by now.
    onError: () => {
      if (!TextInput.State.currentlyFocusedInput()) input.current?.focus();
    },
  });
  // Also after Return, which leaves the field.
  const leave = () => {
    const next = value.trim();
    if (save.isPending) return;
    // A name that was refused is given up on leaving the field once more.
    if (!next || next === name || next === save.variables) onDone();
    else save.mutate(next);
  };

  return (
    <View style={styles.name}>
      <TextInput
        ref={input}
        accessibilityLabel={t("name")}
        value={value}
        onChangeText={setValue}
        onBlur={leave}
        autoFocus={process.env.EXPO_OS !== "android"}
        selectTextOnFocus
        maxLength={100}
        autoComplete="off"
        returnKeyType="done"
        style={styles.input}
      />
      <RefusalText message={save.error ? locationError(save.error) : null} />
    </View>
  );
}

/** A field that adds one place after the other. */
export function AddPlace({
  label,
  parentId,
}: {
  label: string;
  parentId: string | null;
}) {
  const colors = useColors();
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("places");
  const reachable = useServerReachable();
  const locationError = useLocationError();
  const [value, setValue] = useState("");
  const add = useMutation({
    mutationFn: (name: string) => addPlace(name, parentId),
    onSuccess: () => setValue(""),
    onError: (error, name) => {
      if (errorCode(error) !== "location_exists") return;
      const there = placeNamed(listLocations(localDb), parentId, name);
      if (there) showShelfAt(there.id);
    },
  });
  const submit = () => {
    const name = value.trim();
    if (name && !add.isPending) add.mutate(name);
  };

  return (
    <View style={[styles.add, !reachable && styles.unreachable]}>
      <View style={styles.line}>
        <TextInput
          accessibilityLabel={label}
          placeholder={label}
          placeholderTextColor={colors.inkMuted}
          value={value}
          onChangeText={setValue}
          onSubmitEditing={submit}
          editable={reachable}
          maxLength={100}
          autoComplete="off"
          returnKeyType="done"
          // The field stays for the next one.
          submitBehavior="submit"
          style={[styles.input, styles.grows]}
        />
        <RowButton
          label={t("add")}
          accessibilityLabel={label}
          busy={add.isPending}
          disabled={!reachable}
          onPress={submit}
        />
      </View>
      <RefusalText message={add.error ? locationError(add.error) : null} />
    </View>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    name: { flexGrow: 1, flexShrink: 1, flexBasis: "55%", gap: 4 },
    add: { paddingHorizontal: pageMargin, paddingBottom: 24, gap: 4 },
    unreachable: { opacity: 0.5 },
    line: { flexDirection: "row", alignItems: "center", gap: 8 },
    grows: { flex: 1 },
    input: {
      minHeight: 44,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderWidth: 1,
      borderColor: colors.control,
      borderRadius: corners.control,
      backgroundColor: colors.surface,
      fontSize: 16,
      color: colors.ink,
    },
  }),
);

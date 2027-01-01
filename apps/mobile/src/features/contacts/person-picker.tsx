import {
  findOptions,
  fold,
  maxContactName,
  recentPeople,
} from "@hootshelf/core";
import { type Ref, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AccessibilityInfo,
  Pressable,
  StyleSheet,
  Text,
  type TextInputInstance,
  useWindowDimensions,
  View,
  type ViewInstance,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { type ContactItem, listContacts } from "../../data/contacts.ts";
import { namesakes } from "../../data/people.ts";
import { useFormat } from "../../format.ts";
import { themed, useThemed } from "../../use-colors.ts";
import { useLocalData } from "../../use-local-data.ts";
import { Avatar } from "../people/avatar.tsx";
import { ChoicePill } from "../shell/choice-pill.tsx";
import { buttonSpring, Field } from "../shell/form-controls.tsx";
import { largeTextScale } from "../shell/layout.ts";
import type { PersonChoice } from "../shell/picker-handover.ts";
import { PlatformSymbol } from "../shell/symbol.tsx";
import { useHeld } from "../sync/held.ts";

export type { PersonChoice };

/** Those to choose from: somebody whose deletion is held is as good as gone. */
export function usePeople() {
  const { has } = useHeld();
  return useLocalData(listContacts).filter(({ id }) => !has(`contact:${id}`));
}

/**
 * What a person is called where one of them has to be chosen: older libraries
 * can have two of one name, who are then told apart by their last loan.
 */
export function useChoiceLabel(contacts: readonly ContactItem[]) {
  const { t } = useTranslation("phone-people");
  const format = useFormat();
  const alike = namesakes(contacts);
  return ({ id, name, lastLoanOn }: ContactItem) => {
    if (!alike.has(id)) return name;
    const last = lastLoanOn
      ? t("before.lastOn", { date: format.day(lastLoanOn) })
      : t("before.never");
    return `${name}, ${last}`;
  };
}

/** The chosen person's name, or undefined while nobody is chosen. */
export function useChosenName(value: PersonChoice | null) {
  const contacts = usePeople();
  if (!value) return undefined;
  if ("name" in value) return value.name.trim() || undefined;
  return contacts.find((c) => c.id === value.id)?.name;
}

const facesShown = 7;
const suggestionsShown = 5;
const faceSize = 58;

/**
 * Those with the latest loans as faces, then "Someone else", which turns into
 * a field that suggests names while one types. An empty name is nobody.
 */
export function PersonPicker({
  label,
  value,
  onChange,
  hop = 0,
  chosenRef,
  onSubmit,
}: {
  label: string;
  value: PersonChoice | null;
  onChange: (value: PersonChoice) => void;
  /** Raised to make the faces hop, where one of them has yet to be chosen. */
  hop?: number;
  /** Set to where the chosen person stands. */
  chosenRef?: Ref<ViewInstance>;
  /** The return key of the field for a new name. */
  onSubmit?: () => void;
}) {
  const styles = useThemed(themedStyles);
  const { t } = useTranslation("contacts");
  const contacts = usePeople();
  const labelOf = useChoiceLabel(contacts);
  const isLargeText = useWindowDimensions().fontScale > largeTextScale;
  const [opened, setOpened] = useState(false);
  const first = useRef<ViewInstance>(null);
  const chosenFace = useRef<ViewInstance>(null);
  const [suggestionsTaken, setSuggestionsTaken] = useState(0);
  const field = useRef<TextInputInstance>(null);
  // A new name that someone already has means that person, as on the server.
  const chosen =
    value &&
    contacts.find((contact) =>
      "id" in value
        ? contact.id === value.id
        : fold(contact.name) === fold(value.name.trim()),
    );
  const faces = recentPeople(contacts, chosen?.id, facesShown).slice(
    0,
    facesShown,
  );
  const typed = value && "name" in value ? value.name : "";
  const typing =
    opened || contacts.length === 0 || (value !== null && "name" in value);
  const suggested =
    typed.trim() === ""
      ? []
      : findOptions(
          contacts.map((contact) => ({ ...contact, label: contact.name })),
          typed,
        )
          .filter(({ id }) => id !== chosen?.id)
          .slice(0, suggestionsShown);

  const choose = (id: string) => {
    setOpened(false);
    onChange({ id });
  };

  useEffect(() => {
    if (hop === 0) return;
    const target = first.current ?? field.current;
    if (target) AccessibilityInfo.sendAccessibilityEvent(target, "focus");
  }, [hop]);

  // The pill pressed goes with the field: a screen reader goes on at the face.
  useEffect(() => {
    if (suggestionsTaken > 0 && chosenFace.current) {
      AccessibilityInfo.sendAccessibilityEvent(chosenFace.current, "focus");
    }
  }, [suggestionsTaken]);

  return (
    <View style={styles.picker}>
      <Text style={styles.label}>{label}</Text>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
        style={styles.faces}
      >
        {faces.map((contact, index) => (
          <Face
            key={contact.id}
            ref={(node) => {
              if (index === 0) first.current = node;
              if (contact.id === chosen?.id) chosenFace.current = node;
            }}
            pictureRef={contact.id === chosen?.id ? chosenRef : undefined}
            person={contact}
            label={labelOf(contact)}
            selected={contact.id === chosen?.id}
            hop={hop}
            index={index}
            wide={isLargeText}
            onPress={() => choose(contact.id)}
          />
        ))}
        {!typing && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("picker.someoneElse")}
            onPress={() => setOpened(true)}
            style={[styles.face, isLargeText && styles.wideFace]}
          >
            <View style={styles.ring}>
              <View style={styles.plus}>
                <PlatformSymbol
                  name="plus"
                  size={24}
                  color={styles.ink.color}
                />
              </View>
            </View>
            <Text style={styles.name} numberOfLines={2}>
              {t("picker.someoneElse")}
            </Text>
          </Pressable>
        )}
      </View>
      {typing && (
        <View
          ref={chosen ? undefined : chosenRef}
          collapsable={false}
          style={styles.typing}
        >
          <Field
            ref={field}
            label={t("picker.find")}
            value={typed}
            onChangeText={(name) => {
              setOpened(true);
              onChange({ name });
            }}
            autoFocus={opened}
            onSubmitEditing={onSubmit}
            returnKeyType={onSubmit && "done"}
            autoCapitalize="words"
            autoComplete="off"
            autoCorrect={false}
            maxLength={maxContactName}
          />
          {suggested.length > 0 && (
            <View style={styles.suggestions}>
              {suggested.map((contact) => (
                <ChoicePill
                  key={contact.id}
                  label={labelOf(contact)}
                  selected={false}
                  onPress={() => {
                    choose(contact.id);
                    setSuggestionsTaken(suggestionsTaken + 1);
                  }}
                />
              ))}
            </View>
          )}
        </View>
      )}
    </View>
  );
}

function Face({
  ref,
  pictureRef,
  person,
  label,
  selected,
  hop,
  index,
  wide,
  onPress,
}: {
  ref?: Ref<ViewInstance>;
  pictureRef?: Ref<ViewInstance>;
  person: { id: string; name: string };
  label: string;
  selected: boolean;
  hop: number;
  index: number;
  wide: boolean;
  onPress: () => void;
}) {
  const styles = useThemed(themedStyles);
  const jump = useSharedValue(0);
  // A face that is new, or stands elsewhere, has not been asked to hop.
  const hopped = useRef(hop);
  useEffect(() => {
    if (hop === hopped.current) return;
    hopped.current = hop;
    jump.set(
      withDelay(
        index * 60,
        withSequence(
          withTiming(-9, { duration: 210 }),
          withTiming(0, { duration: 210 }),
        ),
      ),
    );
  }, [hop, index, jump]);
  const motion = useAnimatedStyle(() => ({
    transform: [
      { translateY: jump.get() },
      { scale: withSpring(selected ? 1.08 : 1, buttonSpring) },
    ],
  }));

  return (
    <Pressable
      ref={ref}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={label}
      onPress={onPress}
      style={[styles.face, wide && styles.wideFace]}
    >
      <Animated.View style={[styles.ring, selected && styles.chosen, motion]}>
        <View ref={pictureRef} collapsable={false}>
          <Avatar person={person} size={faceSize} />
        </View>
      </Animated.View>
      <Text style={styles.name} numberOfLines={2}>
        {label}
      </Text>
    </Pressable>
  );
}

const themedStyles = themed((colors) =>
  StyleSheet.create({
    picker: { gap: 8 },
    label: {
      fontSize: 13,
      lineHeight: 18,
      fontWeight: "600",
      color: colors.ink,
    },
    faces: { flexDirection: "row", flexWrap: "wrap", rowGap: 8 },
    face: { width: 80, alignItems: "center", gap: 4, paddingVertical: 4 },
    wideFace: { width: "33.3%" },
    // 3 thick and 3 away, and there without a colour so that nothing moves.
    ring: {
      padding: 3,
      borderWidth: 3,
      borderRadius: faceSize,
      borderColor: "transparent",
    },
    chosen: { borderColor: colors.accent },
    plus: {
      width: faceSize,
      height: faceSize,
      borderRadius: faceSize / 2,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.raised,
    },
    ink: { color: colors.ink },
    name: {
      fontSize: 15,
      lineHeight: 20,
      fontWeight: "500",
      textAlign: "center",
      color: colors.ink,
    },
    typing: { gap: 8 },
    suggestions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  }),
);

import { formatPath } from "@hootshelf/core";
import { useTranslation } from "react-i18next";
import { Pressable, Text } from "react-native";
import type { BookDetail } from "../../data/library.ts";
import { listLocations } from "../../data/locations.ts";
import { lightColors } from "../../theme.ts";
import { useLocalData } from "../../use-local-data.ts";
import { PlatformSymbol, type SymbolName } from "../shell/symbol.tsx";
import { useIsLeaving } from "./hold-removal.ts";
import { type PlaceLine, placeLine } from "./place-line.ts";
import { pill } from "./status-pill.tsx";
import { useMoveCopy } from "./use-move-copy.ts";

const icons: Record<PlaceLine["kind"], SymbolName> = {
  here: "mappin",
  none: "mappin",
  several: "books.vertical",
  lent: "arrow.up.right",
  borrowed: "arrow.up.right",
  file: "book.closed",
};

/**
 * Where the book stands. A press moves the one copy that is at home, and
 * otherwise goes to the copies and loans further down.
 */
export function PlacePill({
  book,
  borrowedFrom,
  onShowCopies,
}: {
  book: BookDetail;
  borrowedFrom: string | null;
  onShowCopies: () => void;
}) {
  const { t } = useTranslation(["books", "library"]);
  const places = useLocalData(listLocations);
  const move = useMoveCopy(book);
  const isLeaving = useIsLeaving(book);
  const line = placeLine(
    { ...book, borrowedFrom },
    (id) => places.find((place) => place.id === id)?.name ?? "",
  );
  if (!line) return null;

  const home = book.copies.find((copy) => !copy.loan);
  const moves = line.kind === "here" || line.kind === "none";
  const audio = book.files.every((file) => file.format === "audio");
  const words = {
    here: () => (line.kind === "here" ? line.place : ""),
    none: () => t("copies.noLocation"),
    several: () =>
      t("remove.copies", {
        count: line.kind === "several" ? line.count : 0,
      }),
    lent: () =>
      t("head.has", { name: line.kind === "lent" ? line.person : "" }),
    borrowed: () =>
      t("head.lentBy", {
        name: line.kind === "borrowed" ? line.person : "",
      }),
    file: () => t(`library:format.${audio ? "audiobook" : "ebook"}`),
  }[line.kind]();
  const path = home?.location ? formatPath(home.location.path) : "";
  const label = moves
    ? path
      ? t("head.stands", { place: path })
      : t("head.standsNowhere")
    : words;
  const amber = line.kind === "lent";
  const color = amber ? lightColors.onAmber : lightColors.white;

  return (
    <Pressable
      accessibilityRole={line.kind === "file" ? "text" : "button"}
      accessibilityLabel={label}
      accessibilityState={{ disabled: isLeaving }}
      disabled={isLeaving || line.kind === "file"}
      onPress={moves && home ? () => move(home) : onShowCopies}
      style={({ pressed }) => [
        pill.box,
        amber && { backgroundColor: lightColors.amber },
        pressed && pill.pressed,
      ]}
    >
      <PlatformSymbol
        name={line.kind === "file" && audio ? "headphones" : icons[line.kind]}
        size={18}
        color={color}
        contain
      />
      <Text style={[pill.text, { color }]}>{words}</Text>
    </Pressable>
  );
}

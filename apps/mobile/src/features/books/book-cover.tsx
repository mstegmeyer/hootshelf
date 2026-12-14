import { coverFit } from "@hootshelf/core";
import { Image, type ImageSource } from "expo-image";
import { type ReactNode, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { colors, fonts } from "../../theme.ts";
import { onSessionReset, useSession } from "../session/session.ts";
import { useServerReachable } from "../sync/refresh.ts";
import { thumbnailFile } from "./thumbnails.ts";

// Cached images are keyed by the address on the server, not by the server
// or the person: they go with the copy they belong to.
onSessionReset(() => {
  void Image.clearMemoryCache();
  void Image.clearDiskCache();
});

// Enough for the few addresses one cover tries at a time.
const failuresKept = 8;

/** Cloth colours for books without a cover image, as on the web. */
const coverColors = [
  "#6e2f2a",
  "#8a5a1f",
  "#2e4a62",
  "#3f5e6b",
  "#2f4a3e",
  "#7b6a4a",
  "#5b3a5e",
  "#262626",
  "#a0522d",
  "#36514a",
  "#6b5b4b",
  "#9a6b1f",
  "#7a4458",
  "#1f4a5c",
  "#4a4a4a",
  "#6a4a2e",
];

export function coverColor(seed: string) {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return coverColors[Math.abs(hash) % coverColors.length];
}

const sizes = {
  grid: {
    box: {
      paddingTop: 10,
      paddingRight: 8,
      paddingBottom: 8,
      paddingLeft: 12,
      borderTopLeftRadius: 2,
      borderBottomLeftRadius: 2,
      borderTopRightRadius: 4,
      borderBottomRightRadius: 4,
    },
    spine: 4,
    title: { fontSize: 13, lineHeight: 16, paddingRight: 14 },
    author: null,
  },
  page: {
    box: {
      paddingTop: 12,
      paddingRight: 10,
      paddingBottom: 10,
      paddingLeft: 14,
      borderTopLeftRadius: 2,
      borderBottomLeftRadius: 2,
      borderTopRightRadius: 5,
      borderBottomRightRadius: 5,
    },
    spine: 5,
    title: { fontSize: 14, lineHeight: 17, paddingRight: 0 },
    author: { fontSize: 11, lineHeight: 14 },
  },
  small: {
    box: {
      paddingTop: 8,
      paddingRight: 6,
      paddingBottom: 6,
      paddingLeft: 10,
      borderTopLeftRadius: 2,
      borderBottomLeftRadius: 2,
      borderTopRightRadius: 4,
      borderBottomRightRadius: 4,
    },
    spine: 4,
    title: { fontSize: 11, lineHeight: 13, paddingRight: 0 },
    author: null,
  },
  // Too narrow for any text.
  spine: {
    box: {
      paddingTop: 0,
      paddingRight: 0,
      paddingBottom: 0,
      paddingLeft: 0,
      borderTopLeftRadius: 2,
      borderBottomLeftRadius: 2,
      borderTopRightRadius: 3,
      borderBottomRightRadius: 3,
    },
    spine: 3,
    title: null,
    author: null,
  },
} as const;

/**
 * The cover image, or a cloth-coloured stand-in with title and author, as the
 * web draws it. The image is the phone's thumbnail when it has one; from the
 * server it loads only while the server answers. `coverUrl` asks for the
 * full-size image, with the thumbnail standing in until it arrives.
 * Decorative: the title is always shown as text next to it.
 */
export function BookCover({
  id,
  title,
  authors,
  thumbnailUrl,
  coverUrl,
  previewUrl,
  size,
  width,
  children,
}: {
  id: string;
  title: string;
  authors: string[];
  thumbnailUrl: string | null;
  coverUrl?: string | null;
  /** A full address outside the server, such as a catalogue's cover. */
  previewUrl?: string | null;
  size: keyof typeof sizes;
  width: number;
  /** Badges drawn on top of the cover. */
  children?: ReactNode;
}) {
  const { server, token } = useSession();
  const reachable = useServerReachable();
  // Kept per address, since the list recycles a cover for other books.
  const [failed, setFailed] = useState<string[]>([]);
  // Kept per address too, for the same reason.
  const [shape, setShape] = useState<{
    uri: string;
    fit: "cover" | "contain";
  }>();
  const style = sizes[size];
  // Back in reach, the server gets another chance at what failed while away.
  useEffect(() => {
    if (reachable) setFailed((urls) => (urls.length > 0 ? [] : urls));
  }, [reachable]);

  const fromServer = (url: string | null | undefined): ImageSource | null =>
    url && reachable && server && token
      ? {
          uri: `${server}${url}`,
          headers: { Authorization: `Bearer ${token}` },
          cacheKey: url,
        }
      : null;
  const file = thumbnailUrl ? thumbnailFile(thumbnailUrl) : null;
  const thumbnail = file ? { uri: file } : fromServer(thumbnailUrl);
  const preview = previewUrl ? { uri: previewUrl } : null;
  const source = [preview, fromServer(coverUrl), thumbnail].find(
    (candidate) => candidate?.uri && !failed.includes(candidate.uri),
  );

  return (
    <View
      style={[
        styles.box,
        style.box,
        { width, height: width * 1.5, backgroundColor: coverColor(id) },
      ]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {source?.uri ? (
        <Image
          source={source}
          placeholder={source === thumbnail ? undefined : thumbnail}
          recyclingKey={id}
          contentFit={shape?.uri === source.uri ? shape.fit : "cover"}
          onLoad={(event) =>
            setShape({ uri: source.uri as string, fit: coverFit(event.source) })
          }
          style={StyleSheet.absoluteFill}
          onError={() =>
            setFailed((urls) =>
              urls.includes(source.uri as string)
                ? urls
                : [...urls.slice(1 - failuresKept), source.uri as string],
            )
          }
        />
      ) : (
        <>
          <View style={[styles.spine, { width: style.spine }]} />
          {style.title && (
            <FittedTitle
              title={title}
              font={style.title}
              available={
                width -
                style.box.paddingLeft -
                style.box.paddingRight -
                style.title.paddingRight
              }
            />
          )}
          {style.author && (
            <Text style={[styles.author, style.author]} numberOfLines={3}>
              {authors.join(", ")}
            </Text>
          )}
        </>
      )}
      {children}
    </View>
  );
}

/**
 * Shrinks the title until its longest word fits on a line, as the web does.
 * Words are never broken: a cut wherever the cover ends leaves fragments like
 * "Buddenbrook" + "s".
 */
function FittedTitle({
  title,
  font,
  available,
}: {
  title: string;
  font: { fontSize: number; lineHeight: number; paddingRight: number };
  available: number;
}) {
  // Kept with its title, since the list recycles a cover for other books.
  const [measured, setMeasured] = useState<{ title: string; widest: number }>();
  const widest = measured?.title === title ? measured.widest : undefined;
  const scale =
    widest !== undefined && widest > available
      ? Math.floor((available / widest) * 100) / 100
      : 1;

  return (
    <>
      <Text
        style={[
          styles.title,
          font,
          scale < 1 && {
            fontSize: font.fontSize * scale,
            lineHeight: font.lineHeight * scale,
          },
          widest === undefined && styles.hidden,
        ]}
      >
        {title}
      </Text>
      {widest === undefined && (
        // Each word on its own line in a box wide enough for any word.
        <Text
          style={[styles.title, font, styles.measure]}
          onTextLayout={(event) =>
            setMeasured({
              title,
              widest: Math.max(
                0,
                ...event.nativeEvent.lines.map((line) => line.width),
              ),
            })
          }
        >
          {title.split(/\s+/).join("\n")}
        </Text>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  box: {
    overflow: "hidden",
    justifyContent: "space-between",
  },
  spine: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "rgba(0,0,0,0.16)",
  },
  title: {
    fontFamily: fonts.title,
    color: colors.white,
  },
  author: {
    fontWeight: "500",
    letterSpacing: 0.44,
    textTransform: "uppercase",
    color: colors.white,
  },
  hidden: { opacity: 0 },
  measure: {
    position: "absolute",
    width: 10_000,
    paddingRight: 0,
    opacity: 0,
  },
});

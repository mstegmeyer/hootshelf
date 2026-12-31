import {
  coverColorIndex,
  coverFit,
  coverTitleScale,
  coverTones,
  toneOf,
} from "@hootshelf/core";
import { Image, type ImageSource } from "expo-image";
import { type ReactNode, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { withoutTone } from "../../data/thumbnail-name.ts";
import { coverCloths, lightColors } from "../../theme.ts";
import { onSessionReset, useSession } from "../session/session.ts";
import { titleFont } from "../shell/title-font.ts";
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

// For a picture that comes from the server. One that expo-image has kept shows
// at once instead of fading in again.
const fadeIn = { duration: 160, skipOnCacheHit: "all" } as const;

export function coverColor(seed: string) {
  return coverCloths[coverColorIndex(seed, coverCloths.length)];
}

/** The colours of a cover's place without its picture, and of text on it. */
export function coverPlace(id: string, thumbnailUrl: string | null) {
  const tone = toneOf(thumbnailUrl);
  if (!tone)
    return { backgroundColor: coverColor(id), color: lightColors.white };
  const { spine, ink } = coverTones(tone);
  return { backgroundColor: spine, color: ink };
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
    title: { fontSize: 13, lineHeight: 16, paddingRight: 14, maxLines: 7 },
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
    title: { fontSize: 14, lineHeight: 17, paddingRight: 0, maxLines: 6 },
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
    title: { fontSize: 11, lineHeight: 13, paddingRight: 0, maxLines: 5 },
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
 * full-size image, with the thumbnail standing in until it arrives. Without
 * its image, the place has the cover's own colour.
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
  backgroundColor,
  onError,
  children,
}: {
  id: string;
  title: string;
  authors: string[];
  thumbnailUrl: string | null;
  coverUrl?: string | null;
  /**
   * A catalogue's cover or a file of the phone: a full address, or a path on
   * the server for a cover only it can fetch.
   */
  previewUrl?: string | null;
  size: keyof typeof sizes;
  width: number;
  /** Shown while the image loads, instead of the cover's own colour. */
  backgroundColor?: string;
  /** The image did not load. */
  onError?: () => void;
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
  const place = coverPlace(id, thumbnailUrl);
  // Back in reach, the server gets another chance at what failed while away.
  useEffect(() => {
    if (reachable) setFailed((urls) => (urls.length > 0 ? [] : urls));
  }, [reachable]);

  const fromServer = (url: string | null | undefined): ImageSource | null =>
    url && reachable && server && token
      ? {
          uri: `${server}${url}`,
          headers: { Authorization: `Bearer ${token}` },
          cacheKey: withoutTone(url),
        }
      : null;
  const file = thumbnailUrl ? thumbnailFile(thumbnailUrl) : null;
  const thumbnail = file ? { uri: file } : fromServer(thumbnailUrl);
  const preview = previewUrl?.startsWith("/")
    ? fromServer(previewUrl)
    : previewUrl
      ? { uri: previewUrl }
      : null;
  const source = [preview, fromServer(coverUrl), thumbnail].find(
    (candidate) => candidate?.uri && !failed.includes(candidate.uri),
  );

  return (
    <View
      style={[
        styles.box,
        style.box,
        {
          width,
          height: width * 1.5,
          backgroundColor: backgroundColor ?? place.backgroundColor,
        },
      ]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {source?.uri ? (
        <Image
          source={source}
          placeholder={source === thumbnail ? undefined : thumbnail}
          recyclingKey={id}
          // A file of the phone is there at once, also when scrolled back to.
          transition={source.uri === file ? null : fadeIn}
          contentFit={shape?.uri === source.uri ? shape.fit : "cover"}
          onLoad={(event) =>
            setShape({ uri: source.uri as string, fit: coverFit(event.source) })
          }
          style={StyleSheet.absoluteFill}
          onError={() => {
            onError?.();
            setFailed((urls) =>
              urls.includes(source.uri as string)
                ? urls
                : [...urls.slice(1 - failuresKept), source.uri as string],
            );
          }}
        />
      ) : (
        <>
          <View style={[styles.spine, { width: style.spine }]} />
          {style.title && (
            <FittedTitle
              title={title}
              font={style.title}
              color={place.color}
              available={
                width -
                style.box.paddingLeft -
                style.box.paddingRight -
                style.title.paddingRight
              }
            />
          )}
          {style.author && (
            <Text
              style={[styles.author, style.author, { color: place.color }]}
              numberOfLines={3}
            >
              {authors.join(", ")}
            </Text>
          )}
        </>
      )}
      {children}
    </View>
  );
}

// How long the title waits for its measurement before it shows anyway.
const measureTimeoutMs = 300;

/**
 * Shrinks the title until its longest word fits on a line, as the web does,
 * down to a floor, and ends it in an ellipsis after `maxLines`. Above the
 * floor words are never broken: a cut wherever the cover ends leaves
 * fragments like "Buddenbrook" + "s". A title whose measurement never
 * arrives shows anyway.
 */
function FittedTitle({
  title,
  font,
  color,
  available,
}: {
  title: string;
  font: {
    fontSize: number;
    lineHeight: number;
    paddingRight: number;
    maxLines: number;
  };
  color: string;
  available: number;
}) {
  // Kept with its title, since the list recycles a cover for other books.
  const [measured, setMeasured] = useState<{ title: string; widest: number }>();
  const [gaveUp, setGaveUp] = useState<string>();
  const widest = measured?.title === title ? measured.widest : undefined;
  const settled = widest !== undefined || gaveUp === title;
  const scale = coverTitleScale(widest, available);
  const { maxLines, ...textFont } = font;

  useEffect(() => {
    if (widest !== undefined) return;
    const timer = setTimeout(() => setGaveUp(title), measureTimeoutMs);
    return () => clearTimeout(timer);
  }, [title, widest]);

  return (
    <>
      <Text
        numberOfLines={maxLines}
        style={[
          styles.title,
          textFont,
          { color },
          scale < 1 && {
            fontSize: font.fontSize * scale,
            lineHeight: font.lineHeight * scale,
          },
          !settled && styles.hidden,
        ]}
      >
        {title}
      </Text>
      {!settled && (
        // Each word on its own line in a box wide enough for any word.
        <Text
          style={[styles.title, textFont, styles.measure]}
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
  title: titleFont,
  author: {
    fontWeight: "500",
    letterSpacing: 0.44,
    textTransform: "uppercase",
  },
  hidden: { opacity: 0 },
  measure: {
    position: "absolute",
    width: 10_000,
    paddingRight: 0,
    opacity: 0,
  },
});

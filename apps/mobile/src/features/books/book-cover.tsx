import { coverFit, coverTitleScale } from "@hootshelf/core";
import { Image, type ImageSource } from "expo-image";
import { type ReactNode, useEffect, useState } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { withoutTone } from "../../data/thumbnail-name.ts";
import { onSessionReset, useSession } from "../session/session.ts";
import { titleFont } from "../shell/title-font.ts";
import { useServerReachable } from "../sync/refresh.ts";
import {
  coverKey,
  coverPlace,
  coverTransition,
  forgetFits,
  knownFit,
  rememberFit,
} from "./cover-place.ts";
import { thumbnailFile } from "./thumbnails.ts";

// Cached images are keyed by the address on the server, not by the server
// or the person: they go with the copy they belong to.
onSessionReset(() => {
  void Image.clearMemoryCache();
  void Image.clearDiskCache();
  forgetFits();
});

// Enough for the few addresses one cover tries at a time.
const failuresKept = 8;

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
  topSpace,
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
  /** What a badge takes at the top, where the stand-in then has no title. */
  topSpace?: number;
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
  // Kept per cover, for the same reason. What `rememberFit` keeps for the next
  // view does not draw this one again.
  const [shape, setShape] = useState<{
    key: string;
    fit: "cover" | "contain";
  }>();
  const style = sizes[size];
  const place = coverPlace(id, thumbnailUrl);
  // Back in reach, the server gets another chance at what failed while away.
  useEffect(() => {
    if (reachable) setFailed((urls) => (urls.length > 0 ? [] : urls));
  }, [reachable]);

  // Without the tone, so that a picture on screen is not shown anew when its
  // tone arrives.
  const fromServer = (url: string | null | undefined): ImageSource | null =>
    url && reachable && server && token
      ? {
          uri: `${server}${withoutTone(url)}`,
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
  const standIn = source === thumbnail ? undefined : thumbnail;
  // A preview may show another picture than the book's cover.
  const address =
    source && source === preview ? source.uri : (thumbnailUrl ?? coverUrl);
  const key = coverKey(address ?? "");
  const fit = shape?.key === key ? shape.fit : knownFit(key);

  return (
    <View
      style={[
        styles.box,
        style.box,
        topSpace !== undefined && { paddingTop: topSpace },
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
          placeholder={standIn}
          recyclingKey={id}
          transition={coverTransition(file, standIn)}
          contentFit={fit}
          // By default iOS shows only the middle of a stand-in, at its own size,
          // and the picture would jump when it comes.
          placeholderContentFit={fit}
          onLoad={(event) => {
            const loaded = coverFit(event.source);
            rememberFit(key, loaded);
            setShape({ key, fit: loaded });
          }}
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
              height={
                topSpace && width * 1.5 - topSpace - style.box.paddingBottom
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
  height,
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
  /** Where less is left than `maxLines` need. */
  height?: number;
}) {
  const { fontScale } = useWindowDimensions();
  // Kept with its title, since the list recycles a cover for other books.
  const [measured, setMeasured] = useState<{ title: string; widest: number }>();
  const [gaveUp, setGaveUp] = useState<string>();
  const widest = measured?.title === title ? measured.widest : undefined;
  const settled = widest !== undefined || gaveUp === title;
  const scale = coverTitleScale(widest, available);
  const { maxLines, ...textFont } = font;
  const fitting =
    height && Math.floor(height / (font.lineHeight * scale * fontScale));

  useEffect(() => {
    if (widest !== undefined) return;
    const timer = setTimeout(() => setGaveUp(title), measureTimeoutMs);
    return () => clearTimeout(timer);
  }, [title, widest]);

  return (
    <>
      <Text
        numberOfLines={Math.max(1, Math.min(maxLines, fitting ?? maxLines))}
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

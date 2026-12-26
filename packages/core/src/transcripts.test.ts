import { describe, expect, it } from "vitest";
import {
  readTranscript,
  type TranscriptFile,
  type TranscriptTrack,
  trackOfUnknownLength,
  writeTranscript,
} from "./transcripts.ts";
import { writeWebVtt } from "./web-vtt.ts";

const vtt = (...starts: number[]) =>
  writeWebVtt(starts.map((s) => ({ start: s, end: s + 500, text: `at ${s}` })));
const tracks = [
  { name: "01 Intro.mp3", duration: 10_000 },
  { name: "02 Berg.mp3", duration: 20_000 },
];
const file = (name: string, text = vtt(1000)): TranscriptFile => ({
  name,
  text,
});

function accepted(files: TranscriptFile[], against: TranscriptTrack[]) {
  const result = readTranscript(files, against);
  if ("refused" in result) throw new Error(result.refused.reason);
  return result;
}

const fileNames = (files: TranscriptFile[], against = tracks) =>
  accepted(files, against).parts.map((part) => part.file);

describe("readTranscript", () => {
  it("moves each track's lines to its place in the book", () => {
    expect(
      readTranscript(
        [
          { name: "02 berg.vtt", text: vtt(1000) },
          { name: "01 Intro.VTT", text: vtt(2000) },
        ],
        tracks,
      ),
    ).toEqual({
      parts: [
        { file: "01 Intro.VTT", track: "01 Intro.mp3", lines: 1 },
        { file: "02 berg.vtt", track: "02 Berg.mp3", lines: 1 },
      ],
      lines: [
        { start: 2000, end: 2500, text: "at 2000" },
        { start: 11_000, end: 11_500, text: "at 1000" },
      ],
    });
  });

  it("takes one file for the whole book", () => {
    const { parts, lines } = accepted([file("book.vtt", vtt(25_000))], tracks);
    expect(parts).toEqual([{ file: "book.vtt", track: null, lines: 1 }]);
    expect(lines[0]?.start).toBe(25_000);
  });

  it("names the only track of a one-track book", () => {
    const { parts } = accepted([file("x.vtt")], tracks.slice(0, 1));
    expect(parts[0]?.track).toBe("01 Intro.mp3");
  });

  it("matches `01 Intro.mp3.vtt`", () => {
    expect(
      fileNames([file("02 Berg.mp3.vtt"), file("01 Intro.mp3.vtt")]),
    ).toEqual(["01 Intro.mp3.vtt", "02 Berg.mp3.vtt"]);
  });

  it("matches a decomposed name", () => {
    const uber = "01 Über.mp3".normalize("NFC");
    const against = [
      { name: uber, duration: 10_000 },
      { name: "02 Berg.mp3", duration: 20_000 },
    ];
    const decomposed = "01 Über.vtt".normalize("NFD");
    expect(fileNames([file("02 Berg.vtt"), file(decomposed)], against)).toEqual(
      [decomposed, "02 Berg.vtt"],
    );
  });

  it("puts files that fit by name in the order of the tracks", () => {
    const against = [
      { name: "Prolog.mp3", duration: 10_000 },
      { name: "Anfang.mp3", duration: 20_000 },
    ];
    expect(
      fileNames([file("anfang.vtt"), file("PROLOG.vtt")], against),
    ).toEqual(["PROLOG.vtt", "anfang.vtt"]);
  });

  it("takes a file that fits two tracks for the whole book", () => {
    const against = [
      { name: "01.mp3", duration: 10_000 },
      { name: "01.m4a", duration: 20_000 },
    ];
    const { parts, lines } = accepted([file("01.vtt", vtt(25_000))], against);
    expect(parts).toEqual([{ file: "01.vtt", track: null, lines: 1 }]);
    expect(lines[0]?.start).toBe(25_000);
  });

  it("goes by the order of the names when one does not fit", () => {
    expect(fileNames([file("10.vtt"), file("9.vtt")])).toEqual([
      "9.vtt",
      "10.vtt",
    ]);
  });

  it("goes by order when two tracks share a name", () => {
    const against = [
      { name: "01.mp3", duration: 10_000 },
      { name: "01.mp3", duration: 10_000 },
    ];
    expect(fileNames([file("b.vtt"), file("a.vtt")], against)).toEqual([
      "a.vtt",
      "b.vtt",
    ]);
  });

  it.each([
    [
      "three files for two tracks",
      [file("a.vtt"), file("b.vtt"), file("c.vtt")],
      tracks,
      { reason: "wrongNumber", files: 3, tracks: 2 },
    ],
    ["no file", [], tracks, { reason: "wrongNumber", files: 0, tracks: 2 }],
    [
      "a track of unknown length",
      [file("a.vtt")],
      [...tracks, { name: "03 Tal.mp3", duration: 0 }],
      { reason: "unknownLength", track: "03 Tal.mp3" },
    ],
    [
      "an unknown length before a wrong number of files",
      [file("a.vtt"), file("b.vtt"), file("c.vtt")],
      [...tracks.slice(0, 1), { name: "02 Berg.mp3", duration: 0 }],
      { reason: "unknownLength", track: "02 Berg.mp3" },
    ],
    [
      "a line long after the end of the whole book",
      [file("book.vtt", vtt(35_001))],
      tracks,
      { reason: "afterEnd", file: "book.vtt", start: 35_001, end: 30_000 },
    ],
    [
      "a file that is no WebVTT",
      [file("a.vtt", "hello")],
      tracks,
      { reason: "notWebVtt", file: "a.vtt" },
    ],
    [
      "a file without lines",
      [file("a.vtt", "WEBVTT\n")],
      tracks,
      { reason: "noLines", file: "a.vtt" },
    ],
    [
      "a line long after the end of its track",
      [file("01 Intro.vtt", vtt(15_001)), file("02 Berg.vtt")],
      tracks,
      { reason: "afterEnd", file: "01 Intro.vtt", start: 15_001, end: 10_000 },
    ],
  ])("refuses %s", (_, files, against, refused) => {
    expect(readTranscript(files, against)).toEqual({ refused });
  });

  it("accepts an empty file among others", () => {
    const { parts } = accepted(
      [file("01 Intro.vtt", "WEBVTT\n"), file("02 Berg.vtt")],
      tracks,
    );
    expect(parts[0]?.lines).toBe(0);
  });

  it("sets a line just after the end to the end", () => {
    const { lines } = accepted(
      [file("01 Intro.vtt", vtt(15_000)), file("02 Berg.vtt")],
      tracks,
    );
    expect(lines[0]).toEqual({ start: 10_000, end: 10_000, text: "at 15000" });
  });
});

describe("trackOfUnknownLength", () => {
  it("names the first track without a length", () => {
    expect(trackOfUnknownLength(tracks)).toBeNull();
    expect(
      trackOfUnknownLength([
        ...tracks,
        { name: "a.mp3", duration: 0 },
        { name: "b.mp3", duration: 0 },
      ]),
    ).toBe("a.mp3");
  });
});

describe("writeTranscript", () => {
  const lengths = [10_000, 5_000, 8_000].map((duration, i) => ({
    name: `0${i + 1}.mp3`,
    duration,
  }));
  const line = (start: number, end = start + 500, text = `at ${start}`) => ({
    start,
    end,
    text,
  });
  const named = (texts: string[]) =>
    texts.map((text, i) => ({ name: `0${i + 1}.vtt`, text }));

  it("gives each track the lines that start in it", () => {
    expect(
      writeTranscript(
        [0, 9_999, 10_000, 23_000].map((s) => line(s)),
        lengths,
      ),
    ).toEqual([
      writeWebVtt([line(0), line(9_999, 10_000, "at 9999")]),
      writeWebVtt([line(0, 500, "at 10000")]),
      writeWebVtt([line(8_000, 8_000, "at 23000")]),
    ]);
  });

  it("writes a track without a line as an empty file", () => {
    expect(writeTranscript([line(0)], lengths)).toEqual([
      writeWebVtt([line(0)]),
      writeWebVtt([]),
      writeWebVtt([]),
    ]);
  });

  it("reads back what it wrote", () => {
    const lines = [
      line(100, 900, "Salt & <pepper>\nand more"),
      line(10_200),
      line(15_000, 16_000),
    ];
    const read = accepted(named(writeTranscript(lines, lengths)), lengths);
    expect(read.lines).toEqual([
      { ...lines[0], text: "Salt & <pepper> and more" },
      lines[1],
      lines[2],
    ]);
  });

  it("ends a line at the end of the track it begins in", () => {
    const texts = writeTranscript([line(9_500, 11_000)], lengths);
    expect(accepted(named(texts), lengths).lines).toEqual([
      line(9_500, 10_000),
    ]);
  });
});

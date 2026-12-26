import { describe, expect, it } from "vitest";
import { readWebVtt, writeWebVtt } from "./web-vtt.ts";

const cue = (time: string, text: string) => `WEBVTT\n\n${time}\n${text}\n`;

describe("readWebVtt", () => {
  it("reads what whisper.cpp writes", () => {
    expect(
      readWebVtt(
        "WEBVTT\n\n00:00:01.000 --> 00:00:03.500\n Als der Morgen kam,\n\n01:00:00.000 --> 01:00:02.000\n <v Speaker0>stand die Tür offen.\n\n",
      ),
    ).toEqual([
      { start: 1000, end: 3500, text: "Als der Morgen kam," },
      { start: 3_600_000, end: 3_602_000, text: "stand die Tür offen." },
    ]);
  });

  it.each([
    [
      "a byte order mark and Windows line ends",
      "\ufeffWEBVTT\r\n\r\n00:01.000 --> 00:02.000\r\nEins\r\n",
    ],
    [
      "a title, notes, styles, ids and settings",
      "WEBVTT - Dune\n\nNOTE made today\n\nSTYLE\n::cue { color: red }\n\nintro\n00:01.000 --> 00:02.000 align:start position:0%\nEins\n",
    ],
    [
      "one digit for the hours",
      "WEBVTT\n\n0:00:01.000 --> 0:00:02.000\nEins\n",
    ],
    [
      "a broken cue beside a good one",
      "WEBVTT\n\n00:01 --> x\nKaputt\n\n00:01.000 --> 00:02.000\nEins\n",
    ],
  ])("reads a file with %s", (_, file) => {
    expect(readWebVtt(file)).toEqual([
      { start: 1000, end: 2000, text: "Eins" },
    ]);
  });

  it.each([
    ["<i>Der</i> <c.loud>Müller</c>", "Der Müller"],
    ["Tom & Jerry, 3 < 4 > 2", "Tom & Jerry, 3 < 4 > 2"],
    ["Tom &amp; Jerry &lt;b&gt;", "Tom & Jerry <b>"],
    ["zwei\nZeilen", "zwei Zeilen"],
    ["Tom&apos;s, Ben&#x27;s, Jo&#39;s", "Tom's, Ben's, Jo's"],
    ["&amp;lt;", "&lt;"],
    ["a\0b", "a\ufffdb"],
  ])("cleans the text %j", (text, clean) => {
    expect(readWebVtt(cue("00:01.000 --> 00:02.000", text))?.[0]?.text).toBe(
      clean,
    );
  });

  it.each([
    ["no line", "\n"],
    ["a line that holds only a space", "\n \n"],
  ])("starts a new cue after %s before its timing", (_, between) => {
    const file = `WEBVTT\n\n00:01.000 --> 00:02.000\nEins${between}00:03.000 --> 00:04.000\nZwei\n`;
    expect(readWebVtt(file)).toEqual([
      { start: 1000, end: 2000, text: "Eins" },
      { start: 3000, end: 4000, text: "Zwei" },
    ]);
  });

  it("reads a long run of unclosed tags in time", () => {
    const text = "<a".repeat(500_000);
    expect(readWebVtt(cue("00:01.000 --> 00:02.000", text))?.[0]?.text).toBe(
      text,
    );
  });

  it("takes the start for an end before it", () => {
    expect(readWebVtt(cue("00:05.000 --> 00:02.000", "Eins"))).toEqual([
      { start: 5000, end: 5000, text: "Eins" },
    ]);
  });

  it("drops empty cues and sorts by start", () => {
    const file =
      "WEBVTT\n\n00:05.000 --> 00:06.000\nZwei\n\n00:03.000 --> 00:04.000\n<i> </i>\n\n00:01.000 --> 00:02.000\nEins\n";
    expect(readWebVtt(file)?.map((line) => line.start)).toEqual([1000, 5000]);
  });

  it("tells a file that is none from one without lines", () => {
    expect(readWebVtt("1\n00:00:01,000 --> 00:00:02,000\nSRT")).toBeNull();
    expect(readWebVtt("WEBVTTX\n")).toBeNull();
    expect(readWebVtt("")).toBeNull();
    expect(readWebVtt("WEBVTT\n")).toEqual([]);
  });
});

describe("writeWebVtt", () => {
  it("reads back what it wrote", () => {
    const lines = [
      { start: 1, end: 999, text: "a --> b & <i>c</i>" },
      { start: 36_000_000, end: 36_061_001, text: "zehn Stunden" },
      { start: 360_000_000, end: 360_000_500, text: "hundert Stunden" },
    ];
    expect(readWebVtt(writeWebVtt(lines))).toEqual(lines);
  });
});

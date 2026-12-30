import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { pdfPageCount } from "./pdf.ts";

const pdf = (body: string | Buffer) =>
  Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.from(body)]);

describe("counting a PDF's pages", () => {
  it("takes the count of the page tree's root", () => {
    const tree =
      "1 0 obj << /Type /Pages /Count 20 /Resources << /Font << >> >> >> endobj " +
      "2 0 obj << /Count 8 /Parent 1 0 R /Type/Pages >> endobj " +
      "3 0 obj << /Type /Outlines /Count 99 >> endobj";
    expect(pdfPageCount(pdf(tree))).toBe(20);
  });

  it("looks into compressed object streams", () => {
    const stream = deflateSync("<</Type/Pages/Count 312/Kids[]>>");
    const object = Buffer.concat([
      Buffer.from(
        "1 0 obj <</Type/ObjStm/Filter/FlateDecode/N 1/First 0>>\nstream\n",
      ),
      stream,
      Buffer.from("\nendstream endobj"),
    ]);
    expect(pdfPageCount(pdf(object))).toBe(312);
  });

  it("finds none where there is no page tree to read", () => {
    expect(pdfPageCount(pdf("Persuasion"))).toBeNull();
    expect(
      pdfPageCount(pdf("<</Type/ObjStm>>\nstream\nnoise\nendstream")),
    ).toBeNull();
  });
});

describe("a crafted PDF", () => {
  const fourMegabytes = 4 * 1024 * 1024;
  const repeated = (piece: string | Buffer) =>
    Buffer.alloc(fourMegabytes, piece);
  const bomb = Buffer.concat([
    Buffer.from("<</Type/ObjStm>>\nstream\n"),
    deflateSync(Buffer.alloc(32 * 1024 * 1024)),
    Buffer.from("\nendstream\n"),
  ]);

  // Each took many seconds; the limit leaves a slow machine room.
  it.each([
    ["unclosed dictionaries", repeated("/Type/ObjStm")],
    ["streams without an end", repeated("/Type/ObjStm>>stream\n")],
    [
      "streams with one end for all",
      Buffer.concat([
        repeated("/Type/ObjStm>>stream\n"),
        Buffer.from("endstream"),
      ]),
    ],
    ["many large streams", repeated(bomb)],
  ])("with %s is read quickly", (_, body) => {
    const file = pdf(body);
    const start = performance.now();
    expect(pdfPageCount(file)).toBeNull();
    expect(performance.now() - start).toBeLessThan(3000);
  });
});

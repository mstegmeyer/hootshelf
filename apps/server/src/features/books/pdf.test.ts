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

import { describe, expect, it } from "vitest";
import { image } from "../../test/epub.ts";
import { imageTypeOf } from "./image-type.ts";

const text = (value: string) => new TextEncoder().encode(value);

describe("imageTypeOf", () => {
  it("tells JPEG, PNG, WebP and GIF by their bytes", async () => {
    expect(imageTypeOf(await image("jpeg"))).toBe("image/jpeg");
    expect(imageTypeOf(await image("png"))).toBe("image/png");
    expect(imageTypeOf(text("RIFF\0\0\0\0WEBPVP8 "))).toBe("image/webp");
    expect(imageTypeOf(text("GIF89a\x01\0\x01\0"))).toBe("image/gif");
  });

  it("knows nothing else, whatever it claims to be", () => {
    expect(imageTypeOf(text('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBe(
      null,
    );
    expect(imageTypeOf(text("<!doctype html><script>alert(1)</script>"))).toBe(
      null,
    );
    expect(imageTypeOf(text("RIFF\0\0\0\0WAVEfmt "))).toBe(null);
    expect(imageTypeOf(new Uint8Array())).toBe(null);
  });
});

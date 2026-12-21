import { describe, expect, it } from "vitest";

import { webpSize } from "@/lib/class-notes/webp-size";

function riff(chunk: string, body: number[]) {
  const head = [..."RIFF"].map((c) => c.charCodeAt(0));
  const size = [0, 0, 0, 0];
  const webp = [..."WEBP"].map((c) => c.charCodeAt(0));
  const tag = [...chunk].map((c) => c.charCodeAt(0));
  return new Uint8Array([...head, ...size, ...webp, ...tag, 0, 0, 0, 0, ...body]);
}

describe("webpSize", () => {
  it("reads a lossy page", () => {
    // bytes 20..: frame tag (3), start code 9d 01 2a, then 14-bit w and h
    const body = [0, 0, 0, 0x9d, 0x01, 0x2a, 1020 & 0xff, 1020 >> 8, 1320 & 0xff, 1320 >> 8];
    expect(webpSize(riff("VP8 ", body))).toEqual({ width: 1020, height: 1320 });
  });

  it("reads a lossless page", () => {
    const bits = (1019 & 0x3fff) | ((1319 & 0x3fff) << 14);
    const body = [0x2f, bits & 0xff, (bits >> 8) & 0xff, (bits >> 16) & 0xff, (bits >> 24) & 0xff, 0, 0, 0, 0, 0];
    expect(webpSize(riff("VP8L", body))).toEqual({ width: 1020, height: 1320 });
  });

  it("reads an extended page", () => {
    // 4 bytes of flags, then canvas width-1 and height-1, three bytes each
    const body = [0, 0, 0, 0, 0xfb, 0x03, 0x00, 0x27, 0x05, 0x00];
    expect(webpSize(riff("VP8X", body))).toEqual({ width: 1020, height: 1320 });
  });

  it("refuses something that is not a WebP", () => {
    expect(webpSize(new Uint8Array(40))).toBeNull();
    expect(webpSize(new Uint8Array([1, 2, 3]))).toBeNull();
  });
});

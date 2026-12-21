/**
 * The pixel size of a WebP, read from its header.
 *
 * A page's ayah geometry is kept in fractions, but the reader still needs the
 * image's shape to give its frame the right proportions. Taking it from the
 * file beats assuming every page of a printing was scanned at one size —
 * assume it and one odd page silently shifts every mark on it.
 *
 * Covers the three WebP flavours: lossy (VP8), lossless (VP8L) and extended
 * (VP8X), which is what an animated or alpha-bearing file uses.
 */
export function webpSize(buf: Uint8Array): { width: number; height: number } | null {
  const ascii = (at: number, n: number) => String.fromCharCode(...buf.subarray(at, at + n));
  if (buf.length < 30 || ascii(0, 4) !== "RIFF" || ascii(8, 4) !== "WEBP") return null;

  const chunk = ascii(12, 4);

  if (chunk === "VP8 ") {
    // Keyframe header: a 3-byte start code, then 14-bit width and height.
    if (!(buf[23] === 0x9d && buf[24] === 0x01 && buf[25] === 0x2a)) return null;
    return { width: (buf[26] | (buf[27] << 8)) & 0x3fff, height: (buf[28] | (buf[29] << 8)) & 0x3fff };
  }

  if (chunk === "VP8L") {
    if (buf[20] !== 0x2f) return null;
    const bits = buf[21] | (buf[22] << 8) | (buf[23] << 16) | (buf[24] << 24);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }

  if (chunk === "VP8X") {
    const at = (i: number) => buf[24 + i] | (buf[25 + i] << 8) | (buf[26 + i] << 16);
    return { width: at(0) + 1, height: at(3) + 1 };
  }

  return null;
}

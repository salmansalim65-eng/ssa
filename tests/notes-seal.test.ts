import { beforeAll, describe, expect, it } from "vitest";

import { sealKey, sealToken, unsealToken } from "@/lib/notes/seal";

describe("sealing a refresh token", () => {
  let key: Buffer;
  beforeAll(() => {
    process.env.NOTES_SEAL_SECRET = "a-test-secret-that-is-long-enough";
    key = sealKey()!;
  });

  it("gives back exactly what was sealed", () => {
    const token = "M.C123_BAY.0.U.-Cq9…a_long_microsoft_refresh_token";
    expect(unsealToken(sealToken(token, key), key)).toBe(token);
  });

  it("never stores the token in the clear", () => {
    const sealed = sealToken("secret-token-value", key);
    expect(sealed).not.toContain("secret-token-value");
  });

  it("refuses what another key sealed, and anything tampered with", () => {
    const other = Buffer.alloc(32, 7);
    const sealed = sealToken("x", key);
    expect(unsealToken(sealed, other)).toBeNull();
    expect(unsealToken(sealed.slice(0, -2) + "aa", key)).toBeNull();
    expect(unsealToken("not sealed at all", key)).toBeNull();
    expect(unsealToken(null, key)).toBeNull();
  });
});

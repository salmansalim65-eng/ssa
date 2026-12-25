import { describe, expect, it } from "vitest";

import { GraphError, isLockedSection } from "@/lib/notes/onenote";

const LOCKED =
  '{"error":{"code":"20185","message":"Encrypted sections are not accessible.","innerError":{}}}';

describe("a section locked with a password in OneNote", () => {
  it("is recognised by Graph's own code", () => {
    expect(isLockedSection(new GraphError(403, "20185", LOCKED))).toBe(true);
  });

  it("is recognised from what Graph said, even without the code", () => {
    expect(isLockedSection(new GraphError(403, null, LOCKED))).toBe(true);
  });

  it("is not confused with a refusal that ends the import", () => {
    // the token expired, or the permission was taken away
    expect(isLockedSection(new GraphError(401, null, '{"error":{"code":"InvalidAuthenticationToken"}}'))).toBe(false);
    // asked too fast
    expect(isLockedSection(new GraphError(429, null, '{"error":{"code":"ActivityLimitReached"}}'))).toBe(false);
    // a different 403 entirely
    expect(isLockedSection(new GraphError(403, "20166", '{"error":{"code":"20166"}}'))).toBe(false);
  });

  it("is not claimed for an error that did not come from Graph", () => {
    expect(isLockedSection(new Error("Encrypted sections are not accessible."))).toBe(false);
    expect(isLockedSection(null)).toBe(false);
  });
});

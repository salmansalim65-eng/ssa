import { describe, expect, it } from "vitest";

import { RateLimited, retryAfterSeconds } from "@/lib/notes/onenote";

describe("how long to wait when Microsoft says too fast", () => {
  it("does what Retry-After asks", () => {
    expect(retryAfterSeconds("30", 0)).toBe(30);
    expect(retryAfterSeconds("1", 3)).toBe(1);
  });

  it("backs off, doubling, when Microsoft says nothing", () => {
    expect(retryAfterSeconds(null, 0)).toBe(5);
    expect(retryAfterSeconds(null, 1)).toBe(10);
    expect(retryAfterSeconds(null, 2)).toBe(20);
    // never longer than a minute on a guess
    expect(retryAfterSeconds(null, 9)).toBe(60);
  });

  it("ignores nonsense in the header rather than waiting forever", () => {
    expect(retryAfterSeconds("soon", 0)).toBe(5);
    expect(retryAfterSeconds("-5", 0)).toBe(5);
    expect(retryAfterSeconds("", 1)).toBe(10);
    // even an honest but absurd answer is capped
    expect(retryAfterSeconds("99999", 0)).toBe(600);
  });

  it("carries the seconds, so the card can say when to press again", () => {
    expect(new RateLimited(45).retryAfterSeconds).toBe(45);
  });
});

import { describe, expect, it, vi } from "vitest";

import { openOutsideFrame, type WindowLike } from "@/lib/leave-frame";

const URL_ = "https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize?x=1";

/** A window that is not inside a frame: top is itself. */
function plainWindow() {
  const w = {
    location: { href: "https://ssa-delta-one.vercel.app/notes" },
    open: vi.fn(() => ({})),
  } as unknown as WindowLike & { open: ReturnType<typeof vi.fn> };
  (w as { self: unknown }).self = w;
  (w as { top: unknown }).top = w;
  return w;
}

/** A window inside one of SSA's tabs: top is the shell around it. */
function framedWindow() {
  const top = { location: { href: "https://ssa-delta-one.vercel.app/notes" } };
  const w = {
    top,
    location: { href: "https://ssa-delta-one.vercel.app/notes" },
    open: vi.fn(() => ({})),
  } as unknown as WindowLike & { open: ReturnType<typeof vi.fn> };
  (w as { self: unknown }).self = w;
  return w;
}

describe("sending a sign-in out of the frame", () => {
  it("navigates this window when there is no frame", () => {
    const w = plainWindow();
    expect(openOutsideFrame(URL_, w)).toBe(true);
    expect(w.location.href).toBe(URL_);
    expect(w.open).not.toHaveBeenCalled();
  });

  it("navigates the WHOLE window from inside a tab, not the tab", () => {
    const w = framedWindow();
    expect(openOutsideFrame(URL_, w)).toBe(true);
    expect(w.top!.location.href).toBe(URL_);
    // the frame itself is left where it was
    expect(w.location.href).toBe("https://ssa-delta-one.vercel.app/notes");
  });

  it("opens a new tab when the window around it cannot be touched", () => {
    const w = framedWindow();
    Object.defineProperty(w, "top", {
      get() {
        throw new Error("cross-origin");
      },
    });
    expect(openOutsideFrame(URL_, w)).toBe(true);
    expect(w.open).toHaveBeenCalledWith(URL_, "_blank", "noopener,noreferrer");
  });

  it("says so when the browser blocks even that, instead of failing quietly", () => {
    const w = framedWindow();
    Object.defineProperty(w, "top", {
      get() {
        throw new Error("cross-origin");
      },
    });
    w.open.mockReturnValue(null);
    expect(openOutsideFrame(URL_, w)).toBe(false);
  });
});

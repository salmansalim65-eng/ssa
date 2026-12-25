/**
 * Sending the whole window somewhere, from a page that is inside a frame.
 *
 * SSA opens each page of the menu in its own frame, so that switching tabs
 * keeps every page as it was. That is right for SSA's own pages and wrong for
 * somebody else's sign-in: Microsoft, like every sign-in page worth trusting,
 * refuses to be drawn inside a frame — it sends X-Frame-Options and the frame
 * shows a blank broken page instead. The person pressed a button and got
 * nothing, with nothing to tell them why.
 *
 * So a sign-in is sent to the TOP window. The frame is SSA's own and so is the
 * window around it, so this is allowed; and when the page is open at its own
 * address there is no frame and an ordinary navigation is what happens.
 *
 * It returns whether it managed to go. A caller that gets `false` must put the
 * address in front of the person as something they can press themselves rather
 * than leave them pressing a button that does nothing.
 */
export type WindowLike = {
  self: unknown;
  top: { location: { href: string } } | null;
  location: { href: string };
  open: (url: string, target: string, features: string) => unknown;
};

export function openOutsideFrame(url: string, win?: WindowLike): boolean {
  const w = win ?? (typeof window === "undefined" ? null : (window as unknown as WindowLike));
  if (!w) return false;

  // Not in a frame at all: this window IS the whole window.
  try {
    if (w.top === (w.self as WindowLike["top"])) {
      w.location.href = url;
      return true;
    }
  } catch {
    // Reading `top` across origins throws; then it is certainly a frame.
  }

  // In a frame: the whole window has to go, or the sign-in will not render.
  try {
    if (w.top) {
      w.top.location.href = url;
      return true;
    }
  } catch {
    // A top window this page may not touch. Fall through.
  }

  // Last resort: a new tab. Blocked by the browser is a real answer, not a
  // silent failure — the caller shows the address instead.
  try {
    return Boolean(w.open(url, "_blank", "noopener,noreferrer"));
  } catch {
    return false;
  }
}

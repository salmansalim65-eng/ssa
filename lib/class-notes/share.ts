/**
 * A class note, as plain text somebody can read in WhatsApp or an email.
 *
 * The notes are kept the way Sara writes them, which is markdown-flavoured:
 * a reference arrives as `[جامع البيان، تفسير البقرة](<https://…?utm_source=…>)`.
 * Markdown renders nowhere in a WhatsApp message or a plain mail, so a shared
 * note would carry its brackets, its angle brackets and a tracking parameter
 * into the reader's screen. Flattening them is the whole of what this does —
 * the words themselves are never touched.
 */

/** Query parameters that say where a link was copied from, not what it points at. */
const TRACKING = /^(utm_[a-z_]+|fbclid|gclid|igshid|mc_[a-z]+|ref|ref_src|si)$/i;

/** A link without the parameters that only describe where it was copied from. */
export function cleanUrl(url: string): string {
  try {
    const u = new URL(url);
    for (const key of [...u.searchParams.keys()]) {
      if (TRACKING.test(key)) u.searchParams.delete(key);
    }
    // A '?' left behind by deleting every parameter reads as a typo.
    return u.search === "" ? u.toString().replace(/\?$/, "") : u.toString();
  } catch {
    // Not a URL this runtime can parse — share it exactly as it was written.
    return url;
  }
}

/** `[label](<url>)` and `[label](url)` → `label — url`, and bare links tidied. */
export function plainText(body: string): string {
  return body
    .replace(/\[([^\]]*)\]\(\s*<?([^)\s>]+)>?\s*\)/g, (_m, label: string, url: string) => {
      const link = cleanUrl(url);
      const text = label.trim();
      return text ? `${text} — ${link}` : link;
    })
    .replace(/<(https?:\/\/[^>\s]+)>/g, (_m, url: string) => cleanUrl(url))
    .replace(/https?:\/\/\S+/g, (m) => cleanUrl(m))
    .replace(/[ \t]+\n/g, "\n")
    .trim();
}

export type ShareTopic = {
  topicTitle: string;
  className: string;
  /** The class date, already formatted for reading. */
  date: string;
  bodies: string[];
};

/**
 * The message itself: what is being shared, where it came from, then the notes
 * one under another. A blank line between notes is what makes a long tafsir
 * readable in a chat bubble.
 */
export function topicShareText({ topicTitle, className, date, bodies }: ShareTopic): string {
  const head = [topicTitle.trim(), [className.trim(), date.trim()].filter(Boolean).join(" · ")]
    .filter(Boolean)
    .join("\n");
  const notes = bodies.map(plainText).filter(Boolean);
  return [head, ...notes].join("\n\n");
}

/** WhatsApp's own share link — opens the app on a phone, web on a desktop. */
export function whatsappHref(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/** A pre-filled mail, left for the person to address and send themselves. */
export function mailtoHref(subject: string, text: string): string {
  return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;
}

/**
 * Some mail clients drop a mailto body past a couple of thousand characters,
 * and do it silently. Past this, offer the clipboard instead of pretending.
 */
export const MAILTO_SAFE_LENGTH = 1800;

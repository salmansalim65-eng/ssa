/**
 * What to tell somebody when the import stops partway.
 *
 * It stops on purpose — the run's time is up, or Microsoft asked for a wait
 * longer than the run had left. Neither is a fault of theirs and neither is
 * anything to fix, so what they are shown is what to DO: everything that came
 * in is saved, press again, and if Microsoft named a time, roughly when.
 *
 * Never the raw 429. "Microsoft Graph 429, code 20166" tells a person nothing
 * except that something broke, which is not even true.
 */
export function resumeNote(resumeAfterSeconds?: number): string {
  const saved = "Everything that came in so far is saved.";
  if (!resumeAfterSeconds || resumeAfterSeconds <= 0) {
    return `${saved} Press "Bring notes in" again for the rest.`;
  }
  const minutes = Math.ceil(resumeAfterSeconds / 60);
  const when = resumeAfterSeconds < 90 ? `${Math.ceil(resumeAfterSeconds)} seconds` : `${minutes} minutes`;
  return `${saved} Microsoft asked for a short wait — press "Bring notes in" again in about ${when}.`;
}

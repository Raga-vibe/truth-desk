import { normalize } from "./library.js";

/**
 * Deterministic claim extraction (Guide rule 8). Code runs before any LLM.
 * A claim only counts if its text actually appears in the transcript.
 * No claim in the transcript means NO_CLAIM, never a guessed verdict.
 */
export function extractClaim(transcript: string, claimedClaim: string): { claim: string; ok: boolean; reason: string } {
  const clean = transcript.trim();
  if (!clean) return { claim: "", ok: false, reason: "empty transcript" };
  const claim = claimedClaim.trim();
  if (!claim) return { claim: "", ok: false, reason: "no claim supplied" };
  if (!normalize(clean).includes(normalize(claim))) {
    return { claim, ok: false, reason: "claim text not found in transcript" };
  }
  return { claim, ok: true, reason: "claim verified in transcript" };
}

/** First sentence of the transcript, used only as the extractive summary seed. */
export function firstSentence(text: string): string {
  const match = text.trim().match(/^[^.!?]+[.!?]/);
  return match ? match[0].trim() : text.trim().slice(0, 140);
}

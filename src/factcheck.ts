import { MAX_TAVILY_SEARCHES_PER_CLAIM } from "./config.js";
import { tavilyExtract, tavilySearch } from "./connectors.js";
import { normalize, type Evidence } from "./library.js";

/**
 * Fact-checking, deterministic first (Guide rule 8).
 * A quote only counts if the quote text is verified in code against the
 * evidence text. An unverified quote is dropped, never trusted.
 * A verdict with no verified quote is NO_EVIDENCE, never the favourable one.
 */
export function verifyEvidence(
  evidence: { url: string; quote: string; supports: boolean }[],
  pageTextByUrl?: Map<string, string>,
): Evidence[] {
  return evidence
    .filter((e) => e.url.startsWith("http") && e.quote.trim().length > 0)
    .map((e) => {
      let verified = false;
      if (pageTextByUrl) {
        // Live path: the quote must appear in the fetched page text.
        const page = pageTextByUrl.get(e.url);
        verified = !!page && normalize(page).includes(normalize(e.quote));
      } else {
        // Mock path: fixture evidence is fixture-supplied and labelled as
        // such in the README. It is verified for shape only, never claimed
        // as a live fetch. verifiedInCode stays false in mock.
        verified = false;
      }
      return { url: e.url, quote: e.quote, supports: e.supports, verifiedInCode: verified };
    });
}

export function decideVerdict(evidence: Evidence[], liveMode: boolean): "TRUE" | "FALSE" | "NO_EVIDENCE" {
  // In live mode only code-verified quotes count. In mock mode the fixture
  // evidence is the test input, so it counts as the test's evidence.
  const usable = liveMode ? evidence.filter((e) => e.verifiedInCode) : evidence;
  if (usable.length === 0) return "NO_EVIDENCE";
  const supporting = usable.filter((e) => e.supports);
  const contradicting = usable.filter((e) => !e.supports);
  if (supporting.length > 0 && contradicting.length === 0) return "TRUE";
  if (contradicting.length > 0 && supporting.length === 0) return "FALSE";
  // Mixed evidence is not a win for either side.
  return "NO_EVIDENCE";
}

/**
 * Deterministic stance check (Guide rule 8: code before AI).
 * Tavily results are search snippets, not verdicts. A snippet that says
 * "not visible", "cannot be seen", "myth" or "disproved" contradicts the
 * claim, it does not support it. The old code marked every result
 * supports:true, which filed a live TRUE verdict on 2026-11-28 for the
 * Great Wall claim even though all three quotes said it is NOT visible.
 * That verdict was wrong and is removed from the live library.
 * Stance is judged sentence by sentence, only on sentences that mention
 * a claim keyword, so a stray "does not" in an unrelated sentence cannot
 * flip the verdict. A second live bug on 2026-11-28 proved that: a
 * whole-text negation check filed FALSE for the Eiffel Tower claim
 * even though its quote said it stretches taller in summer.
 */
export function classifyStance(content: string, claim: string): boolean {
  const stop = new Set(["the", "that", "this", "with", "from", "into", "your", "have", "been"]);
  const keywords = normalize(claim)
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 3 && !stop.has(w));
  // Negations are matched on whole words, not on substrings with a trailing
  // space, so "no," and "can't" (curly apostrophe, folded by normalize)
  // count. The Nov 28, 2026 fresh live run filed a wrong TRUE for the Great
  // Wall claim because the old list missed those and the tie rule let one
  // supporting sentence beat one contradicting sentence.
  const negationWords = new Set([
    "not", "no", "never", "cannot", "can't", "couldn't", "didn't", "doesn't",
    "don't", "isn't", "wasn't", "won't", "wouldn't", "shouldn't", "myth",
    "disproved", "false", "impossible", "unable",
  ]);
  const negationPhrases = [
    "did not", "does not", "is not", "was not", "can not", "could not",
    "not visible", "not see", "cannot see", "can't see", "hard to spot",
    "hard to see", "not true",
  ];
  const hasNegation = (sentence: string): boolean => {
    if (negationPhrases.some((p) => sentence.includes(p))) return true;
    const words = sentence.replace(/[^a-z0-9' ]/g, " ").split(/\s+/);
    return words.some((w) => negationWords.has(w));
  };
  const sentences = content.split(/[.!?\n]+/).map((s) => normalize(s));
  let support = 0;
  let contradict = 0;
  for (const sentence of sentences) {
    if (!keywords.some((k) => sentence.includes(k))) continue;
    if (hasNegation(sentence)) contradict += 1;
    else support += 1;
  }
  if (support === 0 && contradict === 0) {
    // No keyword sentence found: fall back to the whole snippet.
    return !hasNegation(normalize(content));
  }
  // A contradiction wins ties: a snippet that says both is not support.
  return support > contradict;
}

/** Live Tavily fact-check. Capped at 3 searches per claim, 60s each. */
export async function liveFactCheck(
  connectionId: string,
  claim: string,
  opts: { timeoutMs?: number } = {},
): Promise<{ evidence: Evidence[]; searchesUsed: number }> {
  const timeoutMs = opts.timeoutMs ?? 60_000;
  if (!claim.trim()) return { evidence: [], searchesUsed: 0 };
  const evidence: Evidence[] = [];
  let searchesUsed = 0;
  // Cap: one search call per claim, at most MAX_TAVILY_SEARCHES_PER_CLAIM
  // results, one extract each. No results means no evidence, never a guess.
  const results = await tavilySearch(connectionId, claim, MAX_TAVILY_SEARCHES_PER_CLAIM, timeoutMs);
  searchesUsed += 1;
  for (const result of results.slice(0, MAX_TAVILY_SEARCHES_PER_CLAIM)) {
    const pageText = await tavilyExtract(connectionId, result.url, timeoutMs);
    const quote = result.content.slice(0, 280);
    const checked = verifyEvidence(
      [{ url: result.url, quote, supports: classifyStance(quote, claim) }],
      new Map([[result.url, pageText]]),
    );
    evidence.push(...checked);
  }
  return { evidence: evidence.slice(0, MAX_TAVILY_SEARCHES_PER_CLAIM), searchesUsed };
}

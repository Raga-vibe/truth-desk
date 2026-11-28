import { REQUEST_TIMEOUT_MS } from "./config.js";

/**
 * Optional LLM wording only. The verdict label is decided in code
 * (factcheck.ts) and an LLM is never allowed to change it.
 * Model locked: google/gemma-4-26b-a4b-it:free on OpenRouter, same as PaperTrail.
 * No key means no call. Mock mode never calls this.
 */
export async function llmRewriteSummary(
  apiKey: string,
  baseUrl: string,
  model: string,
  input: { transcript: string; claim: string; verdict: string; evidenceQuotes: string[] },
): Promise<{ text: string; calls: number; costUsd: number } | null> {
  if (!apiKey) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(`${baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        model,
        messages: [
          {
            role: "system",
            content:
              "Rewrite this verdict summary in one plain sentence. Do not change the verdict, do not add facts, do not invent evidence. Use only the transcript and quotes given.",
          },
          {
            role: "user",
            content: `Transcript: ${input.transcript}\nClaim: ${input.claim}\nVerdict: ${input.verdict}\nEvidence quotes: ${input.evidenceQuotes.join(" | ")}`,
          },
        ],
        max_tokens: 120,
      }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const text = body.choices?.[0]?.message?.content?.trim();
    return text ? { text, calls: 1, costUsd: 0 } : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Deterministic extractive summary. No LLM, no new facts. */
export function extractiveSummary(
  verdict: string,
  claim: string,
  evidence: { quote: string; supports: boolean }[],
  reason = "",
): string {
  if (verdict === "BLOCKED" || verdict === "FAILED") {
    return `Blocked: ${reason || "the note could not be checked safely"}. No verdict for or against the claim "${claim}" is given.`;
  }
  if (verdict === "NO_EVIDENCE") {
    return `No verified evidence was found for the claim "${claim}", so no verdict for or against it is given.`;
  }
  if (verdict === "NO_CLAIM") {
    return "No checkable claim was found in the voice note, so nothing was verified.";
  }
  const quote = evidence[0]?.quote ?? "";
  const direction = verdict === "TRUE" ? "supports" : "contradicts";
  return quote
    ? `Evidence ${direction} the claim "${claim}": "${quote}"`
    : `The claim "${claim}" was judged ${verdict} on the available evidence.`;
}

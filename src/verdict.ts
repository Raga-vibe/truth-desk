import { join } from "node:path";
import { MAX_NOTES_PER_RUN, type Config } from "./config.js";
import { extractClaim } from "./extract.js";
import { decideVerdict, liveFactCheck, verifyEvidence } from "./factcheck.js";
import { extractiveSummary, llmRewriteSummary } from "./llm.js";
import { Library, noteHash, type NoteFixture, type Verdict, type VerdictLabel } from "./library.js";
import { Trace } from "./trace.js";
import { transcribeNote } from "./transcribe.js";

export interface RunResult {
  runId: number;
  filed: number;
  skipped: number;
  failed: number;
  verdicts: Verdict[];
  errors: string[];
}

/**
 * One run processes at most MAX_NOTES_PER_RUN notes (1). The mock `run`
 * command calls this once per fixture, so each fixture is its own run with
 * its own trace file. Deterministic order: transcribe, extract claim in
 * code, fact-check in code, decide verdict in code, then optionally let
 * the LLM rewrite the wording only. A failure never produces a favourable
 * verdict: it produces BLOCKED or NO_EVIDENCE.
 */
export async function processNote(
  lib: Library,
  config: Config,
  fixture: NoteFixture,
): Promise<RunResult> {
  const runId = lib.startRun();
  const trace = new Trace(runId, join(config.dataDir, "traces"));
  const errors: string[] = [];
  const verdicts: Verdict[] = [];
  let filed = 0;
  let skipped = 0;
  let failed = 0;

  // Cap: 1 note per run.
  const notes = [fixture].slice(0, MAX_NOTES_PER_RUN);
  for (const note of notes) {
    // Audio notes have no transcript until AssemblyAI returns one, so
    // dedupe cannot run before transcription. Typed notes dedupe first.
    const isAudio = !!note.audioUrl;
    let id = `verdict-${runId}-${noteHash(note.transcript || note.audioUrl || note.id)}`;
    if (!isAudio && lib.has(note.transcript)) {
      skipped += 1;
      trace.log("dedupe", note.id, `already filed as ${lib.get(note.transcript)?.id}, skipped`, "skipped", {
        extra: { noteId: note.id },
      });
      continue;
    }

    let verdictLabel: VerdictLabel;
    let summary = "";
    let reason = "";
    let source = config.liveConnectors ? "assemblyai-gateway" : "mock-fixture";
    let evidence = verifyEvidence(note.evidence);
    let searchesUsed = 0;
    let llmCalls = 0;

    try {
      const { transcript, source: transcriptSource } = await transcribeNote(note, {
        liveConnectors: config.liveConnectors,
        assemblyaiConnectionId: config.connectionIds["assemblyai"] ?? "",
      });
      source = transcriptSource;
      if (isAudio) {
        // The filed verdict carries the real transcript, and dedupe runs
        // on it, so the same voice note never files twice.
        note.transcript = transcript;
        id = `verdict-${runId}-${noteHash(note.transcript)}`;
        if (lib.has(note.transcript)) {
          skipped += 1;
          trace.log("dedupe", note.id, `already filed as ${lib.get(note.transcript)?.id}, skipped`, "skipped", {
            extra: { noteId: note.id },
          });
          continue;
        }
      }
      trace.log("transcribe", note.id, `transcript via ${source}, ${transcript.length} chars`, "ok", {
        costUsd: 0,
        extra: { noteId: note.id, source },
      });
      if (!transcript.trim()) {
        // Failure path: empty audio/transcript is BLOCKED, never a guess.
        verdictLabel = "BLOCKED";
        reason = "empty transcript: no audio content to check";
        errors.push(`${note.id}: ${reason}`);
        trace.log("transcribe", note.id, reason, "blocked", { extra: { noteId: note.id } });
      } else {
        const claimCheck = extractClaim(transcript, note.claim);
        trace.log("extract", note.id, claimCheck.reason, claimCheck.ok ? "ok" : "blocked", {
          extra: { claim: claimCheck.claim },
        });
        if (!claimCheck.ok) {
          // Failure path: missing claim, or a claim that is not in the
          // transcript, is BLOCKED, never a guessed verdict.
          verdictLabel = "BLOCKED";
          reason = claimCheck.reason;
          errors.push(`${note.id}: ${reason}`);
        } else if (config.liveConnectors) {
          const live = await liveFactCheck(config.connectionIds["tavily"] ?? "", claimCheck.claim);
          evidence = live.evidence;
          searchesUsed = live.searchesUsed;
          verdictLabel = decideVerdict(evidence, true);
          // No results or mixed evidence decides NO_EVIDENCE in code.
          reason =
            evidence.length === 0
              ? "Tavily returned no usable evidence for this claim"
              : verdictLabel === "NO_EVIDENCE"
                ? "evidence was mixed or unverified, so neither side wins"
                : verdictLabel === "TRUE"
                  ? "verified evidence supports the claim"
                  : "verified evidence contradicts the claim";
          trace.log("factcheck", note.id, `live Tavily, ${searchesUsed} searches, ${evidence.length} evidence items`, "ok", {
            evidenceUrls: evidence.map((e) => e.url),
            extra: { searchesUsed },
          });
        } else {
          verdictLabel = decideVerdict(evidence, false);
          reason =
            evidence.length === 0
              ? "no evidence was supplied for this claim"
              : verdictLabel === "NO_EVIDENCE"
                ? "evidence was mixed, so neither side wins"
                : verdictLabel === "TRUE"
                  ? "evidence supports the claim"
                  : "evidence contradicts the claim";
          trace.log("factcheck", note.id, `mock evidence, ${evidence.length} items, verdict ${verdictLabel}`, "ok", {
            evidenceUrls: evidence.map((e) => e.url),
            extra: { expected: note.expectedVerdict, matched: verdictLabel === note.expectedVerdict },
          });
        }
      }
    } catch (err) {
      // Failure path: any provider error (AssemblyAI failure, Tavily
      // timeout, gateway error) is BLOCKED, never a favourable guess.
      verdictLabel = "BLOCKED";
      failed += 1;
      const message = err instanceof Error ? err.message : String(err);
      reason = `processing failed: ${message}`;
      errors.push(`${note.id}: ${message}`);
      trace.log("run", note.id, message, "blocked");
      const failedVerdict: Verdict = {
        id,
        noteId: note.id,
        recordedAt: note.recordedAt,
        transcript: note.transcript,
        claim: note.claim,
        verdict: verdictLabel,
        reason,
        evidenceUrls: [],
        inputs: { transcriptLength: note.transcript.length, claim: note.claim, source },
        summary: `Blocked: ${reason}. No verdict for or against the claim is given.`,
        evidence: [],
        searchesUsed: 0,
        llmCalls: 0,
        costUsd: 0,
        mode: config.mockMode ? "mock" : "live",
        createdAt: new Date().toISOString(),
      };
      lib.fileVerdict(failedVerdict);
      verdicts.push(failedVerdict);
      continue;
    }

    summary = extractiveSummary(verdictLabel, note.claim, evidence, reason);
    // LLM may only rewrite wording, never the label. Mock never calls it.
    // Blocked verdicts are never rewritten: the failure wording stays exact.
    if (config.summaryMode === "llm" && config.llmApiKey && verdictLabel !== "BLOCKED") {
      const rewritten = await llmRewriteSummary(config.llmApiKey, config.llmBaseUrl, config.llmModel, {
        transcript: note.transcript,
        claim: note.claim,
        verdict: verdictLabel,
        evidenceQuotes: evidence.map((e) => e.quote),
      });
      if (rewritten) {
        summary = rewritten.text;
        llmCalls = rewritten.calls;
      }
    }

    const verdict: Verdict = {
      id,
      noteId: note.id,
      recordedAt: note.recordedAt,
      transcript: note.transcript,
      claim: note.claim,
      verdict: verdictLabel,
      reason,
      evidenceUrls: evidence.map((e) => e.url),
      inputs: { transcriptLength: note.transcript.length, claim: note.claim, source },
      summary,
      evidence,
      searchesUsed,
      llmCalls,
      costUsd: 0,
      mode: config.mockMode ? "mock" : "live",
      createdAt: new Date().toISOString(),
    };
    lib.fileVerdict(verdict);
    verdicts.push(verdict);
    filed += 1;
    trace.log("verdict", note.id, `${verdictLabel}: ${summary}`, verdictLabel === "BLOCKED" ? "blocked" : "ok", {
      evidenceUrls: evidence.map((e) => e.url),
      costUsd: 0,
      extra: { verdictId: id, reason, expected: note.expectedVerdict, matched: verdictLabel === note.expectedVerdict },
    });
  }

  return { runId, filed, skipped, failed, verdicts, errors };
}

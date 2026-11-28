import { cpSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadConfig, resolveInside } from "../src/config.js";
import { classifyStance, decideVerdict, liveFactCheck } from "../src/factcheck.js";
import { transcribeAudioUrl } from "../src/transcribe.js";
import { Library, loadFixtures, type NoteFixture } from "../src/library.js";
import { processNote } from "../src/verdict.js";

/**
 * Stage 2 failure-path suite (Guide rules 5, 9, 11). Hermetic: fresh temp
 * dirs, no keys, no real network. Every failure must file BLOCKED or
 * NO_EVIDENCE, never a favourable guess. A failure is a non-zero exit.
 */

let passed = 0;
function ok(name: string, cond: boolean, detail = ""): void {
  if (!cond) throw new Error(`FAIL: ${name}${detail ? ` (${detail})` : ""}`);
  passed += 1;
  console.log(`ok - ${name}`);
}

// Stance check: the Nov 28, 2026 fresh live run filed a wrong TRUE for the
// Great Wall claim because all three quotes contradict it. These must
// classify as contradicting, and the true Eiffel quote as supporting.
const greatWallClaim = "The Great Wall of China is visible from the Moon with the naked eye";
ok("stance: Britannica contradict", !classifyStance("You typically can\u2019t see the Great Wall of China from space. A popular myth, the claim was disproved when astronauts stated that the Great Wall of China was not visible with the naked eye from the Moon", greatWallClaim));
ok("stance: table contradict", !classifyStance("| Object | Visible from low Earth orbit? | Why | Great Wall of China | No, with the naked eye | Narrow width, low contrast with surrounding terrain |", greatWallClaim));
ok("stance: NASA contradict", !classifyStance("NASA says the wall certainly isn't visible from the Moon. From low orbit it is very hard to spot.", greatWallClaim));
ok("stance: Eiffel support", classifyStance("In summer the Eiffel Tower grows by about 15 centimetres as the iron expands in the heat.", "The Eiffel Tower grows taller in summer"));

const originalFetch = globalThis.fetch;

function stubFetch(handler: (url: unknown, init?: { signal?: AbortSignal; body?: unknown }) => Promise<unknown>): void {
  globalThis.fetch = handler as unknown as typeof fetch;
}
function restoreFetch(): void {
  globalThis.fetch = originalFetch;
}
function jsonResponse(body: unknown): unknown {
  return { ok: true, status: 200, json: async () => body };
}

const workdir = mkdtempSync(join(tmpdir(), "truth-desk-failure-"));
cpSync(join(process.cwd(), "fixtures"), join(workdir, "fixtures"), { recursive: true });
const config = loadConfig(process.env, workdir);
const lib = new Library(config.dataDir, config.verdictsDir);
const fixtures = loadFixtures(config.fixturesDir);
const note1 = fixtures.find((f) => f.id === "note-001")!;

function fixture(id: string, transcript: string, claim: string, evidence: NoteFixture["evidence"]): NoteFixture {
  return { id, recordedAt: "2026-11-28T02:59:00+01:00", transcript, claim, expectedVerdict: "NO_EVIDENCE", evidence };
}

// 1. Empty audio / transcript -> BLOCKED, filed, never TRUE or FALSE.
const empty = await processNote(lib, config, fixture("fail-empty", "", "Something happened last night", []));
ok("empty transcript files BLOCKED", empty.verdicts[0]?.verdict === "BLOCKED", `got ${empty.verdicts[0]?.verdict}`);
ok("empty transcript is filed once", empty.filed === 1 && empty.skipped === 0);
ok("empty transcript verdict carries a reason", (empty.verdicts[0]?.reason ?? "").length > 10);

// 2. Missing claim (claim not in the transcript) -> BLOCKED.
const missing = await processNote(
  lib,
  config,
  fixture("fail-noclaim", "I saw something weird last night and I cannot explain it.", "The moon is made of cheese", []),
);
ok("missing claim files BLOCKED", missing.verdicts[0]?.verdict === "BLOCKED", `got ${missing.verdicts[0]?.verdict}`);
ok("missing claim reason names the problem", (missing.verdicts[0]?.reason ?? "").includes("not found in transcript"));

// 3. Duplicate note -> second run files nothing, skips one (dedupe by hash).
const first = await processNote(lib, config, note1);
ok("first filing of note-001 files 1", first.filed === 1);
const dup = await processNote(lib, config, note1);
ok("duplicate note files 0 and skips 1", dup.filed === 0 && dup.skipped === 1, `got ${dup.filed} filed / ${dup.skipped} skipped`);

// 4. Tavily returns no results -> NO_EVIDENCE, never a guess.
try {
  stubFetch(async () => jsonResponse({ results: [] }));
  const noResults = await liveFactCheck("conn-test", "My neighbour's cat predicted the 2026 World Cup final score");
  ok("Tavily no results gives 0 evidence", noResults.evidence.length === 0);
  ok("Tavily no results decides NO_EVIDENCE", decideVerdict(noResults.evidence, true) === "NO_EVIDENCE");
} finally {
  restoreFetch();
}

// 5. Tavily timeout -> the call aborts fast instead of hanging (60s cap, tested at 50ms).
try {
  stubFetch((_url, init) => {
    return new Promise((_resolve, reject) => {
      const signal = init?.signal;
      if (!signal) return;
      if (signal.aborted) reject(new DOMException("aborted", "AbortError"));
      else signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")), { once: true });
    });
  });
  const started = Date.now();
  let timedOut = false;
  try {
    await liveFactCheck("conn-test", "The Eiffel Tower grows taller in summer", { timeoutMs: 50 });
  } catch {
    timedOut = true;
  }
  const elapsedMs = Date.now() - started;
  ok("Tavily timeout throws instead of hanging", timedOut);
  ok("Tavily timeout aborts in under 5s", elapsedMs < 5000, `${elapsedMs}ms`);
} finally {
  restoreFetch();
}

// 6. AssemblyAI failure -> the call throws, and a live run files BLOCKED.
try {
  stubFetch(async () => ({ ok: false, status: 500, json: async () => ({}) }));
  let threw = false;
  try {
    await transcribeAudioUrl("https://example.com/note.mp3", "conn-test");
  } catch (err) {
    threw = String(err).includes("assemblyai");
  }
  ok("AssemblyAI 500 throws", threw);
} finally {
  restoreFetch();
}
const liveWorkdir = mkdtempSync(join(tmpdir(), "truth-desk-failure-live-"));
cpSync(join(process.cwd(), "fixtures"), join(liveWorkdir, "fixtures"), { recursive: true });
const liveConfig = loadConfig({ ...process.env, LIVE_CONNECTORS: "true" }, liveWorkdir);
const liveLib = new Library(liveConfig.dataDir, liveConfig.verdictsDir);
const liveFail = await processNote(liveLib, liveConfig, note1);
ok(
  "live run with no AssemblyAI connector files BLOCKED",
  liveFail.verdicts[0]?.verdict === "BLOCKED",
  `got ${liveFail.verdicts[0]?.verdict}`,
);

// 7. Ambiguous claim (mixed evidence, one for and one against) -> NO_EVIDENCE.
const ambiguous = await processNote(
  lib,
  config,
  fixture(
    "fail-ambiguous",
    "Some people say coffee is good for you and some say coffee is bad for you, I heard both last night.",
    "coffee is good for you",
    [
      { url: "https://example.com/for", quote: "Coffee is good for you.", supports: true },
      { url: "https://example.com/against", quote: "Coffee is bad for you.", supports: false },
    ],
  ),
);
ok("ambiguous claim files NO_EVIDENCE", ambiguous.verdicts[0]?.verdict === "NO_EVIDENCE", `got ${ambiguous.verdicts[0]?.verdict}`);

// 8. Cap test: Tavily returns 10 results, but at most 3 are used.
//    One search call plus at most 3 extracts means at most 4 gateway calls.
try {
  let fetchCalls = 0;
  stubFetch(async (url, init) => {
    fetchCalls += 1;
    const urlStr = String(url);
    if (urlStr.includes("/search")) {
      return jsonResponse({
        results: Array.from({ length: 10 }, (_v, i) => ({ url: `https://example.com/r${i}`, content: `Quote ${i} about the claim.` })),
      });
    }
    const body = JSON.parse(String(init?.body ?? "{}")) as { urls?: string[] };
    const target = body.urls?.[0] ?? "";
    const i = Number(target.match(/\/r(\d+)$/)?.[1] ?? 0);
    return jsonResponse({ results: [{ raw_content: `Page for ${target} says Quote ${i} about the claim. and more text.` }] });
  });
  const capped = await liveFactCheck("conn-test", "The Eiffel Tower grows taller in summer");
  ok("cap: at most 3 evidence items from 10 results", capped.evidence.length <= 3, `got ${capped.evidence.length}`);
  ok("cap: at most 3 searches per claim", capped.searchesUsed <= 3, `got ${capped.searchesUsed}`);
  ok("cap: at most 4 gateway calls (1 search + 3 extracts)", fetchCalls <= 4, `got ${fetchCalls}`);
} finally {
  restoreFetch();
}

// 9. Write guard: writes outside data/ and verdicts/ are refused.
let guardTripped = 0;
// Note: path.join treats an absolute second part as relative, so only
// ".." escapes can leave dataDir. All three below escape it.
for (const bad of ["../outside.json", "../../outside.json", "../../etc/passwd"]) {
  try {
    resolveInside(config.dataDir, bad);
  } catch {
    guardTripped += 1;
  }
}
ok("write guard refuses 3 outside paths", guardTripped === 3, `refused ${guardTripped}/3`);

// 10. Trace and evidence: the BLOCKED verdict JSON carries inputs, claim,
//     evidence URLs, timestamps, decision reason and $0.00 cost.
const blockedFile = join(config.verdictsDir, `${empty.verdicts[0]!.id}.json`);
const blockedJson = JSON.parse(readFileSync(blockedFile, "utf8")) as Record<string, unknown>;
ok("verdict JSON carries a decision reason", typeof blockedJson["reason"] === "string" && (blockedJson["reason"] as string).length > 10);
ok("verdict JSON carries evidence URLs", Array.isArray(blockedJson["evidenceUrls"]));
ok("verdict JSON carries inputs", typeof blockedJson["inputs"] === "object" && blockedJson["inputs"] !== null);
ok("verdict JSON carries timestamps", typeof blockedJson["recordedAt"] === "string" && typeof blockedJson["createdAt"] === "string");
ok("verdict JSON cost is $0.00", blockedJson["costUsd"] === 0);
const traceFiles = readdirSync(join(config.dataDir, "traces"));
const traceText = traceFiles.map((f) => readFileSync(join(config.dataDir, "traces", f), "utf8")).join("\n");
ok("trace records the blocked failure", traceText.includes("blocked") && traceText.includes("empty transcript"));

console.log(`failure test passed: ${passed} checks, 0 LLM calls, $0.00`);

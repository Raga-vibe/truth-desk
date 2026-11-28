import { cpSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadConfig } from "../src/config.js";
import { Library, loadFixtures } from "../src/library.js";
import { processNote } from "../src/verdict.js";

/**
 * Mock smoke test (Stage 1 gate). No keys, no network.
 * Hermetic: runs in a fresh temp dir so it passes regardless of prior runs.
 * Run 1 must file 3 verdicts matching the fixtures' expected verdicts.
 * Run 2 must file 0 and skip 3 (dedupe). A failure is a non-zero exit.
 */
const workdir = mkdtempSync(join(tmpdir(), "truth-desk-test-"));
cpSync(join(process.cwd(), "fixtures"), join(workdir, "fixtures"), { recursive: true });
const config = loadConfig(process.env, workdir);
const lib = new Library(config.dataDir, config.verdictsDir);
const fixtures = loadFixtures(config.fixturesDir);

let filed = 0;
let skipped = 0;
let mismatches: string[] = [];
for (const fixture of fixtures) {
  const result = await processNote(lib, config, fixture);
  filed += result.filed;
  skipped += result.skipped;
  for (const v of result.verdicts) {
    if (v.verdict !== fixture.expectedVerdict) mismatches.push(`${fixture.id}: got ${v.verdict}, expected ${fixture.expectedVerdict}`);
    if (v.llmCalls !== 0) mismatches.push(`${fixture.id}: mock made ${v.llmCalls} LLM calls`);
    if (v.costUsd !== 0) mismatches.push(`${fixture.id}: mock cost ${v.costUsd}`);
  }
}
console.log(`run 1: ${filed} filed, ${skipped} skipped`);
if (filed !== 3) throw new Error(`run 1 expected 3 filed, got ${filed}`);
if (mismatches.length > 0) throw new Error(mismatches.join("; "));

filed = 0;
skipped = 0;
for (const fixture of fixtures) {
  const result = await processNote(lib, config, fixture);
  filed += result.filed;
  skipped += result.skipped;
}
console.log(`run 2: ${filed} filed, ${skipped} skipped (dedupe)`);
if (filed !== 0 || skipped !== 3) throw new Error(`run 2 expected 0 filed / 3 skipped, got ${filed} / ${skipped}`);
console.log("mock test passed: 3 filed then 0 filed / 3 skipped, 0 LLM calls, $0.00");

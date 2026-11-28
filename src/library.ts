import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { resolveInside } from "./config.js";

export type VerdictLabel = "TRUE" | "FALSE" | "NO_EVIDENCE" | "NO_CLAIM" | "FAILED" | "BLOCKED";

export interface Evidence {
  url: string;
  quote: string;
  supports: boolean;
  verifiedInCode: boolean;
}

export interface Verdict {
  id: string;
  noteId: string;
  recordedAt: string;
  transcript: string;
  claim: string;
  verdict: VerdictLabel;
  /** Decision reason in plain words. Every verdict carries one (Guide rule 10). */
  reason: string;
  /** Flat list of evidence URLs, mirroring evidence[].url. */
  evidenceUrls: string[];
  /** Inputs that produced this verdict: what was checked and where it came from. */
  inputs: { transcriptLength: number; claim: string; source: string };
  summary: string;
  evidence: Evidence[];
  searchesUsed: number;
  llmCalls: number;
  costUsd: number;
  mode: "mock" | "live";
  createdAt: string;
}

export interface NoteFixture {
  id: string;
  recordedAt: string;
  transcript: string;
  claim: string;
  expectedVerdict: VerdictLabel;
  evidence: { url: string; quote: string; supports: boolean }[];
  /** True when the transcript was typed/pasted by the user in the web form, not from an audio file. */
  transcriptProvided?: boolean;
  /** Public audio URL to transcribe with AssemblyAI, for voice notes. Empty for typed transcripts. */
  audioUrl?: string;
}

export function normalize(text: string): string {
  return text.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').toLowerCase().replace(/\s+/g, " ").trim();
}

export function noteHash(transcript: string): string {
  return createHash("sha256").update(normalize(transcript)).digest("hex").slice(0, 16);
}

/** JSON library keyed by transcript hash. Dedupe is by content, so a re-run files nothing twice. */
export class Library {
  private file: string;
  private verdicts: Record<string, Verdict> = {};
  private runCounter = 0;

  constructor(private dataDir: string, private verdictsDir: string) {
    mkdirSync(dataDir, { recursive: true });
    mkdirSync(verdictsDir, { recursive: true });
    this.file = resolveInside(dataDir, "library.json");
    if (existsSync(this.file)) {
      try {
        const parsed = JSON.parse(readFileSync(this.file, "utf8")) as {
          verdicts?: Record<string, Verdict>;
          runCounter?: number;
        };
        this.verdicts = parsed.verdicts ?? {};
        // Stage 2 added reason / evidenceUrls / inputs. Old verdict files
        // predate them, so fill honest defaults instead of crashing.
        for (const v of Object.values(this.verdicts)) {
          if (!v.reason) v.reason = "filed before Stage 2; decision reason was not recorded";
          if (!v.evidenceUrls) v.evidenceUrls = (v.evidence ?? []).map((e) => e.url);
          if (!v.inputs) {
            v.inputs = {
              transcriptLength: (v.transcript ?? "").length,
              claim: v.claim ?? "",
              source: v.mode === "live" ? "live" : "mock-fixture",
            };
          }
        }
        this.runCounter = parsed.runCounter ?? Object.keys(this.verdicts).length;
      } catch {
        this.verdicts = {};
      }
    }
  }

  startRun(): number {
    this.runCounter += 1;
    this.save();
    return this.runCounter;
  }

  has(transcript: string): boolean {
    return noteHash(transcript) in this.verdicts;
  }

  get(transcript: string): Verdict | undefined {
    return this.verdicts[noteHash(transcript)];
  }

  all(): Verdict[] {
    return Object.values(this.verdicts).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  getById(id: string): Verdict | undefined {
    return Object.values(this.verdicts).find((v) => v.id === id);
  }

  fileVerdict(verdict: Verdict): void {
    this.verdicts[noteHash(verdict.transcript)] = verdict;
    writeFileSync(
      resolveInside(this.verdictsDir, `${verdict.id}.json`),
      JSON.stringify(verdict, null, 2),
    );
    this.save();
  }

  private save(): void {
    writeFileSync(
      this.file,
      JSON.stringify({ verdicts: this.verdicts, runCounter: this.runCounter }, null, 2),
    );
  }
}

export function loadFixtures(fixturesDir: string): NoteFixture[] {
  return readdirSync(fixturesDir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(fixturesDir, f), "utf8")) as NoteFixture);
}

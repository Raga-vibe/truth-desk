import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

export interface TraceEvent {
  ts: string;
  runId: number;
  step: string;
  target: string;
  detail: string;
  status: "ok" | "failed" | "blocked" | "skipped";
  evidenceUrls?: string[];
  costUsd?: number;
  extra?: Record<string, unknown>;
}

/** JSONL trace, one file per run. Records inputs, decisions, evidence and cost (Guide rule 10). */
export class Trace {
  private file: string;

  constructor(runId: number, tracesDir: string) {
    mkdirSync(tracesDir, { recursive: true });
    this.file = join(tracesDir, `${runId}.jsonl`);
  }

  log(
    step: string,
    target: string,
    detail: string,
    status: TraceEvent["status"],
    opts: { evidenceUrls?: string[]; costUsd?: number; extra?: Record<string, unknown> } = {},
  ): void {
    const event: TraceEvent = {
      ts: new Date().toISOString(),
      runId: Number(this.file.match(/(\d+)\.jsonl$/)?.[1] ?? 0),
      step,
      target,
      detail,
      status,
      evidenceUrls: opts.evidenceUrls,
      costUsd: opts.costUsd ?? 0,
      extra: opts.extra,
    };
    appendFileSync(this.file, JSON.stringify(event) + "\n");
  }
}

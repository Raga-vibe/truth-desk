import { join } from "node:path";

export const MAX_NOTES_PER_RUN = 1;
export const MAX_TAVILY_SEARCHES_PER_CLAIM = 3;
export const REQUEST_TIMEOUT_MS = 60_000;
export const LLM_MODEL = "google/gemma-4-26b-a4b-it:free";
export const LLM_BASE_URL = "https://openrouter.ai/api/v1";
export const GATEWAY_LIST_URL = "https://api.sprites.dev/v1/gateway/list";

export interface Config {
  port: number;
  mockMode: boolean;
  summaryMode: "mock" | "llm";
  liveConnectors: boolean;
  dataDir: string;
  fixturesDir: string;
  verdictsDir: string;
  llmApiKey: string;
  llmBaseUrl: string;
  llmModel: string;
  gatewayListUrl: string;
  pineconeIndex: string;
  connectionIds: Record<string, string>;
}

function envInt(value: string | undefined, fallback: number): number {
  const n = Number.parseInt(value ?? "", 10);
  return Number.isFinite(n) ? n : fallback;
}

export function loadConfig(env: NodeJS.ProcessEnv, cwd: string = process.cwd()): Config {
  return {
    port: envInt(env["PORT"], 3000),
    mockMode: (env["MOCK_MODE"] ?? "true").toLowerCase() !== "false",
    summaryMode: (env["SUMMARY_MODE"]?.trim().toLowerCase() ?? "mock") === "llm" ? "llm" : "mock",
    // Live connector calls are opt-in only. Mock is the default and makes zero network calls.
    liveConnectors: (env["LIVE_CONNECTORS"] ?? "false").toLowerCase() === "true",
    dataDir: join(cwd, "data"),
    fixturesDir: join(cwd, "fixtures"),
    verdictsDir: join(cwd, "verdicts"),
    llmApiKey: env["OPENROUTER_API_KEY"]?.trim() ?? "",
    llmBaseUrl: env["LLM_BASE_URL"]?.trim() || LLM_BASE_URL,
    llmModel: env["LLM_MODEL"]?.trim() || LLM_MODEL,
    gatewayListUrl: env["SPRITES_GATEWAY_LIST_URL"]?.trim() || GATEWAY_LIST_URL,
    pineconeIndex: env["PINECONE_INDEX"]?.trim() || "truth-desk-claims",
    connectionIds: {
      assemblyai: env["ASSEMBLYAI_CONNECTION_ID"]?.trim() ?? "",
      tavily: env["TAVILY_CONNECTION_ID"]?.trim() ?? "",
      pinecone: env["PINECONE_CONNECTION_ID"]?.trim() ?? "",
    },
  };
}

/** Writes are only allowed inside data/ and verdicts/. Anything else is refused. */
export function resolveInside(baseDir: string, ...parts: string[]): string {
  const resolved = join(baseDir, ...parts);
  const base = join(baseDir, "") ;
  if (resolved !== baseDir && !resolved.startsWith(base)) {
    throw new Error(`write refused: ${resolved} is outside ${baseDir}`);
  }
  return resolved;
}

import { REQUEST_TIMEOUT_MS } from "./config.js";

/**
 * Sprites connectors, as documented by Fly.io.
 *
 * A connector stores its credential once, in the org, and routes calls
 * through the Sprites gateway. The Sprite never sees the token. Gateway
 * endpoint shape: https://api.sprites.dev/v1/gateway/<provider>/<connection_id>/<path>
 * Access is deny-by-default: a connector with no policy refuses every Sprite.
 * Discovery: GET https://api.sprites.dev/v1/gateway/list returns the
 * connections visible to this Sprite; each entry carries gateway_base_url.
 * No Authorization header is sent from the Sprite; the gateway authenticates
 * the call using the requesting Sprite's identity.
 *
 * This module is UNTESTED LIVE in Stage 1: no Fly.io account exists yet,
 * so no gateway call has ever succeeded here. Mock mode never calls it.
 */

export interface GatewayConnection {
  display_name?: string;
  provider?: string;
  connection_id?: string;
  gateway_base_url?: string;
  [key: string]: unknown;
}

export async function discoverGateway(listUrl: string): Promise<GatewayConnection[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(listUrl, { signal: controller.signal });
    if (!res.ok) return [];
    const body = (await res.json()) as { connections?: GatewayConnection[] };
    return body.connections ?? [];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export function findConnection(
  connections: GatewayConnection[],
  name: string,
): GatewayConnection | undefined {
  const needle = name.toLowerCase();
  return connections.find(
    (c) =>
      (c.display_name ?? "").toLowerCase().includes(needle) ||
      (c.provider ?? "").toLowerCase().includes(needle),
  );
}

export function gatewayUrl(provider: string, connectionId: string, path: string): string {
  const clean = path.startsWith("/") ? path.slice(1) : path;
  return `https://api.sprites.dev/v1/gateway/${provider}/${connectionId}/${clean}`;
}

async function gatewayFetch(
  url: string,
  body: unknown,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`gateway ${res.status} for ${url}`);
    return (await res.json()) as unknown;
  } finally {
    clearTimeout(timer);
  }
}

/** Tavily live search via the gateway. No API key is sent from the Sprite. */
export async function tavilySearch(
  connectionId: string,
  query: string,
  maxResults = 3,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): Promise<{ url: string; content: string }[]> {
  const body = (await gatewayFetch(gatewayUrl("tavily", connectionId, "search"), {
    query,
    max_results: maxResults,
    search_depth: "basic",
  }, timeoutMs)) as { results?: { url: string; content: string }[] };
  return (body.results ?? []).map((r) => ({ url: r.url, content: r.content ?? "" }));
}

/** Tavily live page extract via the gateway. */
export async function tavilyExtract(connectionId: string, url: string, timeoutMs: number = REQUEST_TIMEOUT_MS): Promise<string> {
  const body = (await gatewayFetch(gatewayUrl("tavily", connectionId, "extract"), {
    urls: [url],
  }, timeoutMs)) as { results?: { raw_content?: string; content?: string }[] };
  return body.results?.[0]?.raw_content ?? body.results?.[0]?.content ?? "";
}

/**
 * AssemblyAI live transcription via the gateway. Provider flow is
 * POST /v2/transcript with an audio_url, then poll GET /v2/transcript/{id}
 * until status is completed or error. The gateway injects the credential.
 * UNTESTED LIVE: no AssemblyAI connector exists yet.
 */
export async function assemblyaiTranscribe(
  connectionId: string,
  audioUrl: string,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): Promise<string> {
  const base = `https://api.sprites.dev/v1/gateway/assemblyai/${connectionId}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const create = await fetch(`${base}/v2/transcript`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ audio_url: audioUrl }),
      signal: controller.signal,
    });
    if (!create.ok) throw new Error(`assemblyai create ${create.status}`);
    const created = (await create.json()) as { id: string };
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      const poll = await fetch(`${base}/v2/transcript/${created.id}`, { signal: controller.signal });
      if (!poll.ok) throw new Error(`assemblyai poll ${poll.status}`);
      const done = (await poll.json()) as { status: string; text?: string; error?: string };
      if (done.status === "completed") return done.text ?? "";
      if (done.status === "error") throw new Error(`assemblyai: ${done.error ?? "failed"}`);
    }
    throw new Error("assemblyai: timed out waiting for transcript");
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Pinecone live memory via the gateway. Stores one vector per claim so a
 * repeat claim can be recognised across nights. The embedding here is a
 * deterministic local hash vector in Stage 1; the live Pinecone inference
 * endpoint (POST /embeddings or /rerank) is wired in Stage 2.
 * Update Nov 28, 2026 ~16:57 WAT: the Pinecone connector now exists and is
 * attached, verified via /connected on the live Sprite. pineconeUpsert is
 * still not called in the verdict pipeline, so repeats are still caught by
 * transcript-hash dedupe, not by a live vector lookup.
 */
export async function pineconeUpsert(
  connectionId: string,
  index: string,
  id: string,
  values: number[],
  metadata: Record<string, string>,
): Promise<void> {
  await gatewayFetch(gatewayUrl("pinecone", connectionId, `indexes/${index}/vectors/upsert`), {
    vectors: [{ id, values, metadata }],
  });
}

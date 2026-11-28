import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { Config } from "./config.js";
import { discoverGateway, findConnection } from "./connectors.js";
import { Library, type Verdict } from "./library.js";
import { processNote } from "./verdict.js";

const CSS = `
*{box-sizing:border-box}
body{margin:0;background:#FFFFFF;color:#1D1D1F;font-family:-apple-system,BlinkMacSystemFont,Inter,system-ui,sans-serif;line-height:1.6;font-size:16px;-webkit-font-smoothing:antialiased}
a{color:#0071E3;text-decoration:none;overflow-wrap:anywhere}
a:hover{text-decoration:underline}
.wrap{max-width:720px;margin:0 auto;padding:48px 20px 64px}
h1{font-size:32px;line-height:1.2;letter-spacing:-0.02em;font-weight:700;margin:0 0 8px}
h2{font-size:17px;line-height:1.35;font-weight:600;margin:0 0 8px}
p{margin:8px 0;color:#1D1D1F}
.small{color:#6E6E73;font-size:13px;line-height:1.5}
.sub{color:#6E6E73;margin:0 0 32px;font-size:17px}
.card{border:1px solid #E5E5EA;border-radius:16px;padding:24px;margin:0 0 16px;background:#FFFFFF}
.fail{color:#D70015}
button{background:#0071E3;color:#FFFFFF;border:0;border-radius:12px;padding:0 20px;min-height:48px;font-size:16px;font-weight:600;cursor:pointer;transition:opacity 150ms ease}
button:hover{opacity:0.9}
button:focus-visible{outline:2px solid #0071E3;outline-offset:2px}
input,textarea{width:100%;background:#F5F5F7;color:#1D1D1F;border:1px solid #D2D2D7;border-radius:12px;padding:12px 14px;font:inherit;margin:6px 0 16px}
input:focus,textarea:focus{outline:none;border-color:#0071E3;box-shadow:0 0 0 3px rgba(0,113,227,0.15)}
label{font-size:13px;font-weight:600;color:#1D1D1F}
blockquote{margin:12px 0;padding:12px 16px;border-left:3px solid #0071E3;background:#F5F5F7;border-radius:0 12px 12px 0;color:#1D1D1F;overflow-wrap:anywhere}
@media (max-width:480px){.wrap{padding:32px 16px 48px}h1{font-size:28px}.card{padding:20px}}
@media (prefers-reduced-motion:reduce){*{transition:none}}
`;

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function label(v: Verdict): string {
  return v.verdict === "FALSE" || v.verdict === "BLOCKED" || v.verdict === "FAILED" ? `<strong class="fail">${esc(v.verdict)}</strong>` : `<strong>${esc(v.verdict)}</strong>`;
}

function page(lib: Library, config: Config): string {
  const verdicts = lib.all();
  const failures = verdicts.filter((v) => v.verdict === "BLOCKED" || v.verdict === "FAILED" || v.verdict === "NO_EVIDENCE");
  const failureSection =
    failures.length === 0
      ? ""
      : `<div class="card"><h2 class="fail">Failure cases (${failures.length})</h2>
<p>These notes could not be verified. They are filed as BLOCKED or NO_EVIDENCE, never as a favourable guess.</p>
${failures
  .map(
    (v) => `<p><strong class="fail">${esc(v.verdict)}</strong> &middot; ${esc(v.claim)}<br><span class="small">Reason: ${esc(v.reason ?? "not recorded (pre-Stage 2)")}</span></p>`,
  )
  .join("")}
</div>`;
  const rows = verdicts
    .map(
      (v) => `<div class="card"><h2>${label(v)} ${esc(v.claim)}</h2>
<p>${esc(v.summary)}</p>
<p class="small">Reason: ${esc(v.reason ?? "not recorded (pre-Stage 2)")}</p>
<p class="small">${v.mode === "live" ? "Live" : "Mock"} &middot; Note ${esc(v.noteId)} &middot; recorded ${esc(v.recordedAt)} &middot; ${v.evidence.length} evidence item(s) &middot; ${v.searchesUsed} searches &middot; ${v.llmCalls} LLM calls &middot; $0.00</p>
${v.evidence.map((e) => `<blockquote>"${esc(e.quote)}" - <a href="${esc(e.url)}">${esc(e.url)}</a> ${e.verifiedInCode ? "(verified in code)" : v.mode === "live" ? "(not verified in code)" : "(mock evidence, fixture supplied)"}</blockquote>`).join("")}
</div>`,
    )
    .join("");
  const modeNote = config.mockMode
    ? "Mock mode: no keys, no network, $0. A claim with no verified evidence gets NO_EVIDENCE, never a favourable guess."
    : "Live mode: AssemblyAI and Tavily are attached through the Sprites gateway. Pinecone is not attached. A claim with no verified evidence gets NO_EVIDENCE, never a favourable guess.";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>2AM Truth Desk</title><style>${CSS}</style></head><body><div class="wrap">
<h1>2AM Truth Desk</h1>
<p class="sub">Drop a wild 2am voice note. Wake up to a verified verdict.</p>
<div class="card"><h2>Drop a note</h2>
<form method="post" action="/note"><label for="transcript">Voice-note transcript</label>
<textarea id="transcript" name="transcript" rows="3" required placeholder="I swear the Eiffel Tower grows taller in summer..."></textarea>
<label for="claim">Claim to check (must appear in the transcript)</label>
<input id="claim" name="claim" required placeholder="The Eiffel Tower grows taller in summer">
<button type="submit">Check it by morning</button></form>
<p class="small">${modeNote}</p></div>
${failureSection}
<h2 style="margin:24px 0 12px">Morning verdicts (${verdicts.length})</h2>
${rows || `<div class="card"><p>No verdicts yet. Run <code>npm run dev</code> to file the 3 fixture notes.</p></div>`}
<p class="small"><a href="/verdicts">Verdicts as JSON</a> &middot; <a href="/connected">Connector status</a> &middot; <a href="/healthz">Health</a></p>
</div></body></html>`;
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

export function startServer(lib: Library, config: Config): void {
  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? "/", `http://localhost:${config.port}`);
    try {
      if (req.method === "GET" && url.pathname === "/") {
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        res.end(page(lib, config));
        return;
      }
      if (req.method === "GET" && url.pathname === "/healthz") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ ok: true, verdicts: lib.all().length, mode: config.mockMode ? "mock" : "live" }));
        return;
      }
      if (req.method === "GET" && url.pathname === "/connected") {
        const connections = config.liveConnectors
          ? await discoverGateway(config.gatewayListUrl)
          : [];
        const status = ["assemblyai", "tavily", "pinecone"].map((name) => ({
          connector: name,
          attached: config.liveConnectors ? !!findConnection(connections, name) : false,
          mode: config.liveConnectors ? "live-gateway" : "mock-not-attached",
        }));
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ liveConnectors: config.liveConnectors, connections: status }, null, 2));
        return;
      }
      if (req.method === "GET" && url.pathname === "/verdicts") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(lib.all(), null, 2));
        return;
      }
      if (req.method === "GET" && url.pathname.startsWith("/verdicts/")) {
        const v = lib.getById(url.pathname.slice("/verdicts/".length));
        if (!v) {
          res.writeHead(404, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: "not found" }));
          return;
        }
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(v, null, 2));
        return;
      }
      if (req.method === "POST" && url.pathname === "/note") {
        const body = await readBody(req);
        const params = new URLSearchParams(body);
        const transcript = (params.get("transcript") ?? "").trim();
        const claim = (params.get("claim") ?? "").trim();
        if (!transcript || !claim) {
          res.writeHead(400, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: "transcript and claim are both required" }));
          return;
        }
        const result = await processNote(lib, config, {
          id: `web-${Date.now()}`,
          recordedAt: new Date().toISOString(),
          transcript,
          claim,
          expectedVerdict: "NO_EVIDENCE",
          evidence: [],
          transcriptProvided: true,
        });
        res.writeHead(303, { location: "/" });
        res.end(JSON.stringify(result));
        return;
      }
      res.writeHead(404, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "not found" }));
    } catch (err) {
      res.writeHead(500, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
    }
  });
  server.listen(config.port, () => {
    console.log(`2AM Truth Desk on http://localhost:${config.port} (mode: ${config.mockMode ? "mock" : "live"})`);
  });
}

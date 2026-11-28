import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { Config } from "./config.js";
import { discoverGateway, findConnection } from "./connectors.js";
import { Library, type Verdict } from "./library.js";
import { processNote } from "./verdict.js";

const CSS = `
:root{
--bg:#0B1220;--surface:#111827;--border:#1F2937;--text:#E5E7EB;--muted:#9CA3AF;--accent:#38BDF8;--accent-hover:#7DD3FC;--danger:#DC2626;--danger-text:#F87171;--danger-bg:#1F0A0A;
}
*{box-sizing:border-box}
html{font-size:16px}
body{margin:0;background:var(--bg);color:var(--text);font-family:Inter,system-ui,-apple-system,sans-serif;line-height:1.55}
a{color:var(--accent);overflow-wrap:anywhere}
a:focus-visible,button:focus-visible,input:focus-visible,textarea:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.wrap{max-width:880px;margin:0 auto;padding:32px 20px 64px}
header{display:flex;flex-wrap:wrap;align-items:baseline;gap:12px;margin-bottom:8px}
h1{font-size:28px;margin:0;letter-spacing:-.02em}
.mode{font-size:13px;font-weight:700;padding:4px 12px;border-radius:999px;border:1px solid var(--accent);color:var(--accent)}
.mode.mock{border-color:#374151;color:var(--muted)}
.sub{color:var(--muted);margin:0 0 24px}
.stats{display:flex;flex-wrap:wrap;gap:12px;margin:0 0 24px}
.stat{background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:12px 16px;min-width:120px}
.stat b{display:block;font-size:20px;line-height:1.2}
.stat span{font-size:13px;color:var(--muted)}
.card{background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:20px 22px;margin:0 0 16px;transition:border-color 200ms ease}
.card:hover{border-color:var(--accent)}
.card.verdict-true{border-left:3px solid var(--accent)}
.card.verdict-false,.card.verdict-blocked{border-left:3px solid var(--danger)}
.badge{display:inline-block;font-size:12px;font-weight:600;padding:3px 10px;border-radius:999px;border:1px solid var(--accent);color:var(--accent);margin-right:8px}
.badge.bad{border-color:var(--danger);color:var(--danger-text)}
.badge.blocked{border-color:var(--danger);color:#FFFFFF;background:var(--danger)}
.badge.mut{border-color:#374151;color:var(--muted)}
.badge.live{border-color:var(--accent);color:var(--accent)}
.failcard{border:1px solid var(--danger);border-radius:12px;padding:20px 22px;margin:0 0 16px;background:var(--danger-bg)}
.failcard h2{color:var(--danger-text)}
.failcard p{color:#FECACA}
h2{font-size:17px;margin:0 0 6px}
p{margin:6px 0;color:#D1D5DB}
.small{color:var(--muted);font-size:13px}
button{background:var(--accent);color:#082F49;border:0;border-radius:8px;padding:10px 16px;min-height:44px;font-weight:600;cursor:pointer;transition:background 200ms ease}
button:hover{background:var(--accent-hover)}
input,textarea{width:100%;background:var(--bg);color:var(--text);border:1px solid #374151;border-radius:8px;padding:10px 12px;font:inherit;margin:6px 0 12px}
input:focus,textarea:focus{border-color:var(--accent)}
label{font-size:13px;color:var(--muted)}
blockquote{margin:10px 0;padding:10px 14px;border-left:3px solid var(--accent);background:var(--bg);border-radius:0 8px 8px 0;color:#D1D5DB;overflow-wrap:anywhere}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
@media (max-width:480px){.wrap{padding:24px 16px 48px}h1{font-size:24px}.card{padding:16px}}
`;

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function badge(v: Verdict): string {
  if (v.verdict === "TRUE") return `<span class="badge">TRUE</span>`;
  if (v.verdict === "FALSE") return `<span class="badge bad">FALSE</span>`;
  if (v.verdict === "BLOCKED" || v.verdict === "FAILED") return `<span class="badge blocked">${esc(v.verdict)}</span>`;
  return `<span class="badge mut">${esc(v.verdict)}</span>`;
}

function page(lib: Library, config: Config): string {
  const verdicts = lib.all();
  const liveCount = verdicts.filter((v) => v.mode === "live").length;
  const searches = verdicts.reduce((n, v) => n + v.searchesUsed, 0);
  const failures = verdicts.filter((v) => v.verdict === "BLOCKED" || v.verdict === "FAILED" || v.verdict === "NO_EVIDENCE");
  const failureSection =
    failures.length === 0
      ? ""
      : `<div class="failcard" role="alert"><h2>Failure cases (${failures.length})</h2>
<p>These notes could not be verified. They are shown in red and filed as BLOCKED or NO_EVIDENCE, never as a favourable guess.</p>
${failures
  .map(
    (v) => `<p><strong>${esc(v.verdict)}</strong> &middot; ${esc(v.claim)}<br><span class="small">Reason: ${esc(v.reason ?? "not recorded (pre-Stage 2)")}</span></p>`,
  )
  .join("")}
</div>`;
  const cardClass = (v: Verdict) =>
    v.verdict === "TRUE" ? "card verdict-true" : v.verdict === "FALSE" || v.verdict === "BLOCKED" || v.verdict === "FAILED" ? "card verdict-false" : "card";
  const rows = verdicts
    .map(
      (v) => `<div class="${cardClass(v)}"><h2>${badge(v)} ${esc(v.claim)}</h2>
<p>${esc(v.summary)}</p>
<p class="small">Reason: ${esc(v.reason ?? "not recorded (pre-Stage 2)")}</p>
<p class="small"><span class="badge ${v.mode === "live" ? "live" : "mut"}" role="status" aria-atomic="true">${v.mode === "live" ? "Live" : "Mock"}</span> Note ${esc(v.noteId)} &middot; recorded ${esc(v.recordedAt)} &middot; ${v.evidence.length} evidence item(s) &middot; ${v.searchesUsed} searches &middot; ${v.llmCalls} LLM calls &middot; $0.00</p>
${v.evidence.map((e) => `<blockquote>"${esc(e.quote)}" - <a href="${esc(e.url)}">${esc(e.url)}</a> ${e.verifiedInCode ? "(verified in code)" : v.mode === "live" ? "(not verified in code)" : "(mock evidence, fixture supplied)"}</blockquote>`).join("")}
</div>`,
    )
    .join("");
  const modeNote = config.mockMode
    ? "Mock mode: no keys, no network, $0. A claim with no verified evidence gets NO_EVIDENCE, never a favourable guess."
    : "Live mode: AssemblyAI and Tavily are attached through the Sprites gateway. Pinecone is not attached. A claim with no verified evidence gets NO_EVIDENCE, never a favourable guess.";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>2AM Truth Desk</title><style>${CSS}</style></head><body><div class="wrap">
<header><h1>2AM Truth Desk</h1><span class="mode ${config.mockMode ? "mock" : ""}" role="status" aria-atomic="true">${config.mockMode ? "Mock mode" : "Live on a Sprite"}</span></header>
<p class="sub">Drop a wild 2am voice note. Wake up to a verified verdict. One promise only.</p>
<div class="stats" role="status" aria-atomic="true">
<div class="stat"><b>${verdicts.length}</b><span>morning verdicts</span></div>
<div class="stat"><b>${liveCount} live</b><span>verified on the Sprite</span></div>
<div class="stat"><b>${searches}</b><span>live searches</span></div>
<div class="stat"><b>$0.00</b><span>spent, 0 LLM calls</span></div>
</div>
<div class="card"><h2>Drop a note</h2>
<form method="post" action="/note"><label for="transcript">Voice-note transcript</label>
<textarea id="transcript" name="transcript" rows="3" required aria-describedby="form-help" placeholder="I swear the Eiffel Tower grows taller in summer..."></textarea>
<label for="claim">Claim to check (must appear in the transcript)</label>
<input id="claim" name="claim" required placeholder="The Eiffel Tower grows taller in summer">
<button type="submit">Check it by morning</button></form>
<p class="small" id="form-help">${modeNote}</p></div>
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

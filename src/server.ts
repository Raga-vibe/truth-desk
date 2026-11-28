import { createReadStream, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { join } from "node:path";
import type { Config } from "./config.js";
import { resolveInside } from "./config.js";
import { discoverGateway, findConnection } from "./connectors.js";
import { Library, type Verdict } from "./library.js";
import { transcribeAudioUrl } from "./transcribe.js";
import { processNote } from "./verdict.js";

const CSS = `
*{box-sizing:border-box}
body{margin:0;background:radial-gradient(1200px 560px at 50% -8%,#DCEBFF 0%,rgba(220,235,255,0) 60%),linear-gradient(180deg,#FFFFFF 0%,#F0F6FF 55%,#E4EEFF 100%);color:#1D1D1F;font-family:-apple-system,BlinkMacSystemFont,Inter,system-ui,sans-serif;line-height:1.55;font-size:16px;-webkit-font-smoothing:antialiased}
a{color:#0071E3;text-decoration:none;overflow-wrap:anywhere}
a:hover{text-decoration:underline}
.wrap{max-width:1120px;margin:0 auto;padding:48px 32px 64px}
.eyebrow{font-size:12px;font-weight:700;letter-spacing:.08em;color:#6E6E73;text-transform:uppercase}
h1{font-size:34px;line-height:1.15;letter-spacing:-0.02em;font-weight:700;margin:8px 0}
.sub{color:#6E6E73;margin:0 0 16px;font-size:17px}
.livepill{display:inline-flex;align-items:center;gap:6px;background:#E6F4EA;color:#137333;font-size:13px;font-weight:600;border-radius:999px;padding:6px 12px;margin:0 0 28px}
.livepill i{width:8px;height:8px;border-radius:50%;background:#1E9E50;display:inline-block}
.card{border:1px solid #E5E5EA;border-radius:20px;padding:24px;margin:0 0 16px;background:#FFFFFF}
.formcard{background:#F5F5F7;border-color:#E5E5EA}
h2{font-size:17px;line-height:1.35;font-weight:600;margin:0 0 8px}
p{margin:8px 0;color:#1D1D1F}
.small{color:#6E6E73;font-size:13px;line-height:1.5}
button{background:#0071E3;color:#FFFFFF;border:0;border-radius:12px;padding:0 20px;min-height:48px;font-size:16px;font-weight:600;cursor:pointer;transition:opacity 150ms ease}
button:hover{opacity:0.9}
button:focus-visible{outline:2px solid #0071E3;outline-offset:2px}
input,textarea{width:100%;background:#FFFFFF;color:#1D1D1F;border:1px solid #D2D2D7;border-radius:12px;padding:12px 14px;font:inherit;margin:6px 0 16px}
input:focus,textarea:focus{outline:none;border-color:#0071E3;box-shadow:0 0 0 3px rgba(0,113,227,0.15)}
label{font-size:13px;font-weight:600;color:#1D1D1F}
.chips{display:flex;gap:8px;flex-wrap:wrap;margin:4px 0 16px}
.chip{background:#FFFFFF;color:#1D1D1F;border:1px solid #D2D2D7;border-radius:999px;min-height:36px;padding:0 14px;font-size:14px;font-weight:600;cursor:pointer}
.chip.active{background:#1D1D1F;color:#FFFFFF;border-color:#1D1D1F}
.vcard{border:1px solid #E5E5EA;border-radius:18px;padding:20px;margin:0 0 12px;background:#FFFFFF}
.pill{display:inline-block;font-size:12px;font-weight:700;letter-spacing:.04em;border-radius:999px;padding:4px 10px;margin-bottom:10px}
.pill-true{background:#E6F4EA;color:#137333}
.pill-false{background:#FDECEA;color:#D70015}
.pill-no{background:#F5F5F7;color:#6E6E73}
.pill-blocked{background:#FDECEA;color:#D70015}
.claim{font-size:18px;line-height:1.35;font-weight:650;margin:0 0 6px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.summary{color:#3A3A3C;font-size:15px;margin:6px 0;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.reason{color:#6E6E73;font-size:13px;margin:6px 0 0}
.meta{color:#6E6E73;font-size:12px;margin:10px 0 0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
details.evidence{border-top:1px solid #EFEFF0;margin-top:14px;padding-top:12px}
details.evidence summary{cursor:pointer;color:#0071E3;font-size:14px;font-weight:600}
details.evidence summary:focus-visible{outline:2px solid #0071E3;outline-offset:2px;border-radius:4px}
blockquote{margin:12px 0 0;padding:12px 14px;background:#F5F5F7;border-radius:12px;color:#1D1D1F;font-size:14px;overflow-wrap:anywhere}
blockquote .quote{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
blockquote .src{color:#6E6E73;font-size:13px}
.failrow{display:flex;gap:10px;align-items:flex-start;padding:10px 0;border-top:1px solid #EFEFF0}
.failrow:first-of-type{border-top:0}
.failrow .pill{margin:0;flex:none}
.failrow .claim{font-size:15px;-webkit-line-clamp:1}
.morebtn{width:100%;background:#FFFFFF;color:#0071E3;border:1px solid #D2D2D7;border-radius:12px;min-height:48px;font-size:15px;font-weight:600;cursor:pointer;margin:4px 0 16px}
.morebtn:hover{background:#F5F5F7}
.hidden{display:none}
.foot{color:#6E6E73;font-size:13px}
.recbtn{background:#FFFFFF;color:#0071E3;border:1px solid #0071E3;border-radius:12px;padding:0 16px;min-height:44px;font-size:15px;font-weight:600;cursor:pointer}
.recbtn.recording{background:#FDECEA;color:#D70015;border-color:#D70015}
audio{width:100%;margin:8px 0}
.divider{text-align:center;color:#6E6E73;font-size:13px;margin:16px 0 8px}
@media (min-width:900px){.layout{display:grid;grid-template-columns:400px minmax(0,1fr);gap:28px;align-items:start}.formcard{position:sticky;top:24px}h1{font-size:44px}}
.filebtn{display:inline-flex;align-items:center;background:#FFFFFF;color:#0071E3;border:1px solid #0071E3;border-radius:12px;padding:0 16px;min-height:44px;font-size:15px;font-weight:600;cursor:pointer}
.filebtn:hover{background:#F0F7FF}
@media (max-width:480px){.wrap{padding:32px 16px 48px}h1{font-size:28px}.card,.vcard{padding:20px}}
@media (prefers-reduced-motion:reduce){*{transition:none}}
`;

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function pillClass(v: Verdict): string {
  if (v.verdict === "TRUE") return "pill-true";
  if (v.verdict === "FALSE" || v.verdict === "BLOCKED" || v.verdict === "FAILED") return "pill-false";
  return "pill-no";
}

function groupOf(v: Verdict): string {
  if (v.verdict === "TRUE") return "true";
  if (v.verdict === "FALSE") return "false";
  return "blocked";
}

function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function shortDate(s: string): string {
  return s.slice(0, 10);
}

function page(lib: Library, config: Config): string {
  const verdicts = [...lib.all()].reverse();
  const failures = verdicts.filter((v) => v.verdict === "BLOCKED" || v.verdict === "FAILED" || v.verdict === "NO_EVIDENCE");
  const trueCount = verdicts.filter((v) => v.verdict === "TRUE").length;
  const falseCount = verdicts.filter((v) => v.verdict === "FALSE").length;
  const blockedCount = verdicts.length - trueCount - falseCount;
  const failureSection =
    failures.length === 0
      ? ""
      : `<div class="card"><h2>Could not verify (${failures.length})</h2>
<p class="small">Filed as BLOCKED or NO_EVIDENCE, never as a favourable guess.</p>
${failures
  .map(
    (v) => `<div class="failrow"><span class="pill ${pillClass(v)}">${esc(v.verdict)}</span><div><p class="claim">${esc(v.claim)}</p><p class="reason">${esc(v.reason ?? "not recorded")}</p></div></div>`,
  )
  .join("")}
</div>`;
  const rows = verdicts
    .map((v, i) => {
      const ev = v.evidence.length
        ? `<details class="evidence"><summary>Evidence (${v.evidence.length})</summary>
${v.evidence.map((e) => `<blockquote><span class="quote">"${esc(e.quote)}"</span><br><span class="src"><a href="${esc(e.url)}">${esc(domainOf(e.url))}</a> ${e.verifiedInCode ? "· verified in code" : v.mode === "live" ? "· not verified in code" : "· mock evidence"}</span></blockquote>`).join("")}
</details>`
        : "";
      return `<div class="vcard${i >= 3 ? " extra hidden" : ""}" data-group="${groupOf(v)}"><span class="pill ${pillClass(v)}">${esc(v.verdict)}</span>
<p class="claim">${esc(v.claim)}</p>
<p class="summary">${esc(v.summary)}</p>
<p class="reason">${esc(v.reason ?? "not recorded")}</p>
<p class="meta">${v.mode === "live" ? "Live" : "Mock"} · ${esc(shortDate(v.recordedAt))} · ${v.evidence.length} evidence · ${v.searchesUsed} searches · $0.00</p>
${ev}</div>`;
    })
    .join("");
  const moreButton = verdicts.length > 3 ? `<button type="button" class="morebtn" id="moreBtn">Show all ${verdicts.length} verdicts</button>` : "";
  const modeNote = config.mockMode
    ? "Mock mode: no keys, no network, $0. A claim with no verified evidence gets NO_EVIDENCE, never a favourable guess."
    : "Live mode: AssemblyAI, Tavily and Pinecone are attached through the Sprites gateway. A claim with no verified evidence gets NO_EVIDENCE, never a favourable guess.";
  const livePill = config.mockMode
    ? `<span class="livepill" style="background:#F5F5F7;color:#6E6E73"><i style="background:#6E6E73"></i>Mock mode</span>`
    : `<span class="livepill"><i></i>Live · AssemblyAI + Tavily + Pinecone</span>`;
  const script = `<script>
const recBtn=document.getElementById('recBtn'),recStatus=document.getElementById('recStatus'),audioPreview=document.getElementById('audioPreview'),audioFile=document.getElementById('audioFile');
let mediaRecorder=null,recordedChunks=[],recordedBlob=null;
if(navigator.mediaDevices&&navigator.mediaDevices.getUserMedia){
  recBtn.addEventListener('click',async()=>{
    if(mediaRecorder&&mediaRecorder.state==='recording'){mediaRecorder.stop();return;}
    try{
      const stream=await navigator.mediaDevices.getUserMedia({audio:true});
      recordedChunks=[];
      mediaRecorder=new MediaRecorder(stream);
      mediaRecorder.ondataavailable=e=>{if(e.data.size)recordedChunks.push(e.data);};
      mediaRecorder.onstop=()=>{
        recordedBlob=new Blob(recordedChunks,{type:mediaRecorder.mimeType||'audio/webm'});
        audioPreview.src=URL.createObjectURL(recordedBlob);
        audioPreview.classList.remove('hidden');
        stream.getTracks().forEach(t=>t.stop());
        transcribeAudio(recordedBlob);
      };
      mediaRecorder.start();
      recBtn.textContent='Stop recording';recBtn.classList.add('recording');recStatus.textContent='Recording...';
      mediaRecorder.addEventListener('stop',()=>{recBtn.textContent='Record a voice note';recBtn.classList.remove('recording');},{once:true});
    }catch(e){recStatus.textContent='Microphone blocked. Upload a file instead.';}
  });
}else{recBtn.disabled=true;recStatus.textContent='Recording is not supported in this browser. Upload a file instead.';}
async function transcribeAudio(blob){
  recStatus.textContent='Transcribing your voice note...';
  const fd=new FormData();
  fd.append('audio',blob,blob.name||'voice.webm');
  try{
    const res=await fetch('/transcribe',{method:'POST',body:fd});
    const data=await res.json();
    if(!res.ok)throw new Error(data.error||'transcription failed');
    document.getElementById('transcript').value=data.transcript;
    recordedBlob=null;audioFile.value='';
    recStatus.textContent='Transcript ready. Add your claim, then tap Check this claim.';
  }catch(e){recStatus.textContent='Could not transcribe: '+e.message+' Paste the transcript instead.';}
}
audioFile.addEventListener('change',()=>{if(audioFile.files.length){recordedBlob=null;document.getElementById('fileName').textContent=audioFile.files[0].name;audioPreview.src=URL.createObjectURL(audioFile.files[0]);audioPreview.classList.remove('hidden');transcribeAudio(audioFile.files[0]);}});
document.getElementById('transcript').addEventListener('input',()=>{recordedBlob=null;if(audioFile)audioFile.value='';recStatus.textContent='Using your typed transcript.';});
document.getElementById('noteForm').addEventListener('submit',async(e)=>{
  const transcript=document.getElementById('transcript').value.trim();
  const claim=document.getElementById('claim').value.trim();
  const audioUrl=document.getElementById('audioUrl').value.trim();
  const file=audioFile.files.length?audioFile.files[0]:null;
  const blob=file||recordedBlob;
  const btn=document.getElementById('checkBtn');
  if(!claim){e.preventDefault();alert('Add the claim to check first.');return;}
  if(!transcript&&!blob&&!audioUrl){e.preventDefault();alert('Record a voice note, upload one, or paste a transcript first.');return;}
  btn.disabled=true;btn.textContent='Checking...';
  if(transcript){return;}
  e.preventDefault();
  recStatus.textContent='Transcribing, then checking the claim. This takes about 15 seconds.';
  const fd=new FormData();
  if(blob)fd.append('audio',blob,blob.name||'voice.webm');
  if(audioUrl)fd.append('audioUrl',audioUrl);
  fd.append('claim',claim);
  try{
    const res=await fetch('/voice',{method:'POST',body:fd});
    if(res.redirected){window.location=res.url;return;}
    if(!res.ok){const t=await res.text();btn.disabled=false;btn.textContent='Check this claim';alert('Voice note failed: '+t);return;}
    window.location='/';
  }catch(err){btn.disabled=false;btn.textContent='Check this claim';alert('Voice note failed: '+err.message);}
});
const chips=document.querySelectorAll('.chip');
const cards=[...document.querySelectorAll('.vcard')];
const moreBtn=document.getElementById('moreBtn');
let filter='all',expanded=false;
function apply(){
  let shown=0;
  cards.forEach((c,i)=>{
    const match=filter==='all'||c.dataset.group===filter;
    const inFirst=i<3||expanded;
    c.classList.toggle('hidden',!(match&&inFirst));
    if(match&&inFirst)shown++;
  });
  if(moreBtn){moreBtn.classList.toggle('hidden',filter!=='all');moreBtn.textContent=expanded?'Show less':'Show all '+cards.length+' verdicts';}
}
chips.forEach(ch=>ch.addEventListener('click',()=>{chips.forEach(x=>x.classList.remove('active'));ch.classList.add('active');filter=ch.dataset.filter;apply();}));
if(moreBtn)moreBtn.addEventListener('click',()=>{expanded=!expanded;apply();});
</script>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Truth Desk</title><style>${CSS}</style></head><body><div class="wrap">
<p class="eyebrow">Truth Desk</p>
<h1>Get a verified verdict, any time.</h1>
<p class="sub">Drop a voice note any time. We check the claim and file a verdict.</p>
${livePill}
<div class="layout"><div class="col-form">
<div class="card formcard"><h2>Drop a note</h2>
<form method="post" action="/note" id="noteForm">
<label>Voice note</label>
<p class="small" style="margin-top:0">Record one here, or upload an audio file. In live mode it is transcribed with AssemblyAI, then checked. In mock mode audio is refused, paste the transcript instead.</p>
<div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="recbtn" id="recBtn">Record a voice note</button><span class="small" id="recStatus" style="align-self:center"></span></div>
<audio id="audioPreview" controls class="hidden"></audio>
<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:6px 0 16px"><label for="audioFile" class="filebtn">Choose an audio file</label><span class="small" id="fileName"></span></div>
<input type="file" id="audioFile" name="audio" accept="audio/*" class="hidden">
<label for="audioUrl">Or paste an audio URL</label>
<input id="audioUrl" name="audioUrl" type="url" placeholder="https://example.com/note.mp3">
<p class="divider">or paste the transcript</p>
<label for="transcript">Voice-note transcript</label>
<textarea id="transcript" name="transcript" rows="3" placeholder="I swear the Eiffel Tower grows taller in summer..."></textarea>
<label for="claim">Claim to check (must appear in the transcript)</label>
<input id="claim" name="claim" required placeholder="The Eiffel Tower grows taller in summer">
<button type="submit" id="checkBtn">Check this claim</button></form>
<p class="small">${modeNote}</p></div>
</div><div class="col-main">
${failureSection}
<h2 style="margin:4px 0 12px">Verdicts (${verdicts.length})</h2>
<div class="chips"><button type="button" class="chip active" data-filter="all">All ${verdicts.length}</button><button type="button" class="chip" data-filter="true">True ${trueCount}</button><button type="button" class="chip" data-filter="false">False ${falseCount}</button><button type="button" class="chip" data-filter="blocked">Blocked ${blockedCount}</button></div>
${rows || `<div class="card"><p>No verdicts yet. Run <code>npm run dev</code> to file the 3 fixture notes.</p></div>`}
${moreButton}
</div></div>
<p class="foot"><a href="/verdicts">Verdicts as JSON</a> &middot; <a href="/connected">Connector status</a> &middot; <a href="/healthz">Health</a></p>
</div>${script}</body></html>`;
}

function readBodyBuffer(req: IncomingMessage, limit = 10 * 1024 * 1024): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > limit) {
        reject(new Error("audio too large, max 10 MB"));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function readBody(req: IncomingMessage): Promise<string> {
  return readBodyBuffer(req).then((b) => b.toString("utf8"));
}

/** Minimal multipart parser: one audio file field plus text fields. No dependency. */
function parseMultipart(body: Buffer, contentType: string): { fields: Record<string, string>; file?: { filename: string; contentType: string; data: Buffer } } {
  const boundary = contentType.split("boundary=")[1]?.trim();
  if (!boundary) throw new Error("multipart form needs a boundary");
  const fields: Record<string, string> = {};
  let file: { filename: string; contentType: string; data: Buffer } | undefined;
  const parts = body.toString("latin1").split(`--${boundary}`);
  for (const part of parts) {
    const headerEnd = part.indexOf("\r\n\r\n");
    if (headerEnd < 0) continue;
    const headers = part.slice(0, headerEnd);
    let data = Buffer.from(part.slice(headerEnd + 4), "latin1");
    if (data.length >= 2 && data[data.length - 2] === 13 && data[data.length - 1] === 10) data = data.subarray(0, data.length - 2);
    const nameMatch = headers.match(/name="([^"]+)"/);
    if (!nameMatch) continue;
    const filenameMatch = headers.match(/filename="([^"]*)"/);
    if (filenameMatch && filenameMatch[1]) {
      const typeMatch = headers.match(/Content-Type:\s*([^\r\n]+)/i);
      file = { filename: filenameMatch[1], contentType: (typeMatch?.[1] ?? "application/octet-stream").trim(), data };
    } else {
      fields[nameMatch[1]] = data.toString("utf8").trim();
    }
  }
  return { fields, file };
}

const AUDIO_TYPES: Record<string, string> = {
  ".webm": "audio/webm",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".ogg": "audio/ogg",
  ".mp4": "audio/mp4",
};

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
        const contentType = req.headers["content-type"] ?? "";
        let transcript = "";
        let claim = "";
        if (contentType.includes("multipart/form-data")) {
          const parsed = parseMultipart(await readBodyBuffer(req), contentType);
          transcript = (parsed.fields.transcript ?? "").trim();
          claim = (parsed.fields.claim ?? "").trim();
        } else {
          const body = await readBody(req);
          const params = new URLSearchParams(body);
          transcript = (params.get("transcript") ?? "").trim();
          claim = (params.get("claim") ?? "").trim();
        }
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
      if (req.method === "GET" && url.pathname.startsWith("/audio/")) {
        const name = decodeURIComponent(url.pathname.slice("/audio/".length));
        if (!/^[A-Za-z0-9_-]+\.(webm|mp3|wav|m4a|ogg|mp4)$/.test(name)) {
          res.writeHead(400, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: "bad audio name" }));
          return;
        }
        const audioDir = resolveInside(config.dataDir, "audio");
        const filePath = resolveInside(audioDir, name);
        if (!existsSync(filePath)) {
          res.writeHead(404, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: "not found" }));
          return;
        }
        const ext = name.slice(name.lastIndexOf("."));
        res.writeHead(200, { "content-type": AUDIO_TYPES[ext] ?? "application/octet-stream" });
        createReadStream(filePath).pipe(res);
        return;
      }
      if (req.method === "POST" && url.pathname === "/transcribe") {
        const contentType = req.headers["content-type"] ?? "";
        let audioUrl = "";
        if (contentType.includes("multipart/form-data")) {
          const body = await readBodyBuffer(req);
          const parsed = parseMultipart(body, contentType);
          audioUrl = (parsed.fields.audioUrl ?? "").trim();
          if (parsed.file && parsed.file.data.length > 0) {
            const ext = (parsed.file.filename.slice(parsed.file.filename.lastIndexOf(".")) || ".webm").toLowerCase();
            if (!AUDIO_TYPES[ext]) {
              res.writeHead(400, { "content-type": "application/json" });
              res.end(JSON.stringify({ error: "audio must be webm, mp3, wav, m4a, ogg or mp4" }));
              return;
            }
            const audioName = `voice-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
            const audioDir = resolveInside(config.dataDir, "audio");
            mkdirSync(audioDir, { recursive: true });
            writeFileSync(resolveInside(audioDir, audioName), parsed.file.data);
            const host = req.headers.host ?? `localhost:${config.port}`;
            const proto = host.includes("sprites.app") || req.headers["x-forwarded-proto"] === "https" ? "https" : "http";
            audioUrl = `${proto}://${host}/audio/${audioName}`;
          }
        } else {
          const params = new URLSearchParams(await readBody(req));
          audioUrl = (params.get("audioUrl") ?? "").trim();
        }
        if (!audioUrl) {
          res.writeHead(400, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: "a voice note or audio URL is required" }));
          return;
        }
        if (!config.liveConnectors || !config.connectionIds["assemblyai"]) {
          res.writeHead(400, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: "audio transcription needs live mode; paste the transcript instead" }));
          return;
        }
        try {
          const transcript = await transcribeAudioUrl(audioUrl, config.connectionIds["assemblyai"]);
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify({ transcript, source: "assemblyai-gateway" }));
        } catch (err) {
          res.writeHead(502, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: `transcription failed: ${err instanceof Error ? err.message : String(err)}` }));
        }
        return;
      }
      if (req.method === "POST" && url.pathname === "/voice") {
        const contentType = req.headers["content-type"] ?? "";
        let claim = "";
        let audioUrl = "";
        let audioName = "";
        if (contentType.includes("multipart/form-data")) {
          const body = await readBodyBuffer(req);
          const parsed = parseMultipart(body, contentType);
          claim = (parsed.fields.claim ?? "").trim();
          audioUrl = (parsed.fields.audioUrl ?? "").trim();
          if (parsed.file && parsed.file.data.length > 0) {
            const ext = (parsed.file.filename.slice(parsed.file.filename.lastIndexOf(".")) || ".webm").toLowerCase();
            if (!AUDIO_TYPES[ext]) {
              res.writeHead(400, { "content-type": "application/json" });
              res.end(JSON.stringify({ error: "audio must be webm, mp3, wav, m4a, ogg or mp4" }));
              return;
            }
            audioName = `voice-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
            const audioDir = resolveInside(config.dataDir, "audio");
            mkdirSync(audioDir, { recursive: true });
            writeFileSync(resolveInside(audioDir, audioName), parsed.file.data);
          }
        } else {
          const params = new URLSearchParams(await readBody(req));
          claim = (params.get("claim") ?? "").trim();
          audioUrl = (params.get("audioUrl") ?? "").trim();
        }
        if (!claim || (!audioName && !audioUrl)) {
          res.writeHead(400, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: "a voice note or audio URL, and a claim, are both required" }));
          return;
        }
        if (audioName) {
          const host = req.headers.host ?? `localhost:${config.port}`;
          const proto = host.includes("sprites.app") || req.headers["x-forwarded-proto"] === "https" ? "https" : "http";
          audioUrl = `${proto}://${host}/audio/${audioName}`;
        }
        const result = await processNote(lib, config, {
          id: `web-voice-${Date.now()}`,
          recordedAt: new Date().toISOString(),
          transcript: "",
          claim,
          expectedVerdict: "NO_EVIDENCE",
          evidence: [],
          audioUrl,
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
    console.log(`Truth Desk on http://localhost:${config.port} (mode: ${config.mockMode ? "mock" : "live"})`);
  });
}

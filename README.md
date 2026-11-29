# Truth Desk

**One-sentence pitch:** When you record a voice note any time, you get no check on what you claimed, so this agent transcribes it, fact-checks the claim, and files a verdict.

**One promise only:** drop a voice note, get a verified verdict, any time.

Hacksgiving 2026 entry (Fly.io). Target prize: Weird Uncle Award, $1,000 for the strangest agent. Total pool $5,000. Submissions closed midnight PST Sun Nov 29, 2026, which is Mon Nov 30 09:00 WAT. Winners announced Tue Dec 1 by email. **Submitted Nov 28, 2026 ~20:48 WAT**, confirmation "Your response has been recorded."

## The problem

Voice notes are full of confident claims. Nobody checks them, so the confident version becomes the remembered version.

## The solution

A personal agent that lives on a Fly.io Sprite. You drop in a voice note any time, by recording it, uploading an audio file, or pasting an audio URL. It transcribes it (AssemblyAI connector), pulls the claim out in code, searches the web for evidence (Tavily connector), and files a verdict: TRUE, FALSE, or NO_EVIDENCE. Repeats are caught first by transcript-hash dedupe, then by live Pinecone memory: every filed claim is embedded with Pinecone inference (llama-text-embed-v2, 1024 dims) and upserted into index truth-desk-claims, and a new claim is queried first, a match at 0.85 or above is recognised as a repeat and skipped. A claim with no verified evidence gets NO_EVIDENCE, never a favourable guess. A note that cannot be checked safely gets BLOCKED, also never a favourable guess.

## How it works

1. Drop a voice note any time: record it in the browser, upload an audio file, paste an audio URL, or paste the transcript.
2. Code extracts the claim and checks it actually appears in the transcript. A missing claim files BLOCKED.
3. Code fact-checks against evidence. In live mode a quote only counts if it is found in the fetched page text. In mock mode the fixture evidence is the test input and is labelled as such.
4. Code decides the verdict. Mixed or missing evidence decides NO_EVIDENCE. An LLM may only rewrite the wording, never the label, and never touches a BLOCKED verdict.
5. The verdict is filed as JSON in `verdicts/` and shown on the status page, with a JSONL trace in `data/traces/` recording inputs, decisions, evidence URLs and cost. Failure cases are listed in a red section on the status page.

## Architecture

```
src/index.ts       CLI: run (mock fixtures) or serve (status page)
src/config.ts      caps, env, write guard (data/ and verdicts/ only)
src/transcribe.ts  mock transcript / live AssemblyAI via gateway
src/extract.ts     deterministic claim extraction
src/factcheck.ts   deterministic verdict logic, live Tavily check
src/verdict.ts     pipeline: transcribe, extract, check, decide, file
src/llm.ts         optional OpenRouter wording only, never the label
src/connectors.ts  Sprites gateway discovery + gateway calls
src/library.ts     JSON library, dedupe by transcript hash
src/trace.ts       JSONL trace per run
src/server.ts      GET / , POST /note, GET /verdicts, GET /connected
fixtures/          3 voice-note transcripts with expected verdicts
tests/             run-mock.ts (happy path) + run-failure.ts (failure path)
demo/              DEMO-SCRIPT.md (demo video v3: truth-desk-demo-v3-vo.mp4, 82.7 sec, on YouTube https://youtu.be/x5XpX2MBzQg)
```

## Live demo

Live on a Fly.io Sprite: https://truth-desk-b6337.sprites.app/ (public URL, no token needed). Sprite name `truth-desk`, org `roqeeb-salaudeen`, service `web` running on port 3000, mode live. Verified Nov 28, 2026 ~20:46 WAT: `/healthz` `{"ok":true,"verdicts":9,"mode":"live"}`, `/connected` shows AssemblyAI attached true, Tavily attached true, Pinecone attached true. Status page locally: `http://localhost:3000` after `npm run serve`.

## Evidence

Re-ran Nov 28, 2026 on this VM (Node 24.22.1, `npm test`, exit 0):

- Mock test: run 1 filed 3 (note-001 TRUE, note-002 FALSE, note-003 NO_EVIDENCE, all as expected), run 2 filed 0 and skipped 3 (dedupe by transcript hash). 0 LLM calls, $0.00.
- Failure test: 28 checks passed, 0 LLM calls, $0.00. Empty transcript files BLOCKED. Missing claim (claim not in transcript) files BLOCKED. Duplicate note files 0 and skips 1. Tavily returning no results decides NO_EVIDENCE. Tavily timeout aborts in under 5 seconds instead of hanging. AssemblyAI returning 500 throws, and a live run with no AssemblyAI connector files BLOCKED. Ambiguous claim (mixed evidence) files NO_EVIDENCE. Cap test: Tavily returning 10 results uses at most 3 evidence items, at most 3 searches, at most 4 gateway calls (1 search + 3 extracts). Write guard refuses 3 outside paths. Every BLOCKED verdict JSON carries inputs, claim, evidence URLs, timestamps, decision reason and $0.00 cost, and the trace records the blocked failure. Four stance checks added after a live miss: curly apostrophes fold, negations match on whole words, a contradiction wins ties, stance is judged on the shown quote.
- Local server check, Nov 28, 2026: `npm run dev` filed 3 as expected; POSTing a note whose claim is not in the transcript returned 303 and filed BLOCKED; the status page then showed 4 verdicts (TRUE, FALSE, NO_EVIDENCE, BLOCKED) with a red Failure cases section (`#DC2626`) listing the reason, and `GET /verdicts` confirmed all 4 carry reason, inputs and evidenceUrls.
- Live Sprite check, Nov 28, 2026 ~13:20 WAT: AssemblyAI and Tavily connectors added by Qeeb in the dashboard, allow_all true, verified via Sprites API list. `/connected` on the live URL shows both attached true, Pinecone false. Live Tavily verdicts: Great Wall of China visible from the Moon filed FALSE, verified evidence contradicts, 1 search, evidence from YouTube, Britannica and NASA. Eiffel Tower grows taller in summer filed TRUE, verified evidence supports, 1 search. Two live bugs found and fixed in code first: (1) live mode refused typed transcripts, now web notes use the provided transcript and AssemblyAI is only for audio; (2) live fact-check marked every Tavily result supports:true, filing a wrong TRUE for the Great Wall, fixed with a sentence-level stance check in code, wrong verdict deleted from the live library, re-run filed FALSE. AssemblyAI live: sample audio https://assembly.ai/wildfires.mp3 transcribed via the gateway from inside the Sprite, transcript id 917d39c6-6db0-4782-84b1-f4ffdef3329f, status completed, text about wildfire smoke in Canada.
- Pinecone memory live, Nov 28, 2026 ~17:10 WAT: index truth-desk-claims created (1024 dims, cosine, serverless us-east-1), embeddings via Pinecone inference llama-text-embed-v2. Water-boiling claim filed TRUE and stored; a reworded repeat was skipped with score 1.000 in the trace. The original wildfire verdict was backfilled into Pinecone. A Pinecone failure never blocks a verdict.
- Live library, Nov 28, 2026: 9 verdicts, all live mode, 1 Tavily search each. Eiffel Tower TRUE, Great Wall FALSE, neighbour's cat NO_EVIDENCE, wildfire smoke TRUE from a real uploaded voice note, water boils at 100C TRUE, "There's nothing like the multiverse." NO_EVIDENCE, cats sleep most of the day TRUE, honey never spoils NO_EVIDENCE (mixed, hedged evidence), sharks existed before trees TRUE.

## Quick start

One install:

```bash
npm install
```

One happy-path command:

```bash
npm run build && npm test
```

One failure-path command:

```bash
npm run test:failure
```

Then see it:

```bash
npm run dev        # mock run: files 3 verdicts
npm run serve      # status page on http://localhost:3000
```

Failure path on the page: submit a note whose claim does not appear in its transcript. It files BLOCKED and appears in the red Failure cases section. Run `npm test` twice: the second run files nothing, which proves dedupe.

## Tests

- `npm run test:mock` runs `tests/run-mock.ts`: 3 fixtures filed with expected verdicts, second pass dedupes to 0 filed / 3 skipped, 0 LLM calls, $0.00.
- `npm run test:failure` runs `tests/run-failure.ts`: 28 checks covering empty transcript, missing claim, duplicate, Tavily no results, Tavily timeout, AssemblyAI failure, ambiguous claim, caps, write guard, verdict JSON evidence, and the 4 stance checks. `npm test` runs both.

## Live vs simulated

| Feature | Status | Evidence |
|---|---|---|
| Transcript fixtures + claim extraction in code | LIVE (local) | `npm test`, 3/3 expected verdicts |
| Verdict logic in code, NO_EVIDENCE on no evidence | LIVE (local) | note-003, `src/factcheck.ts` |
| Failure paths file BLOCKED / NO_EVIDENCE | LIVE (local) | `npm run test:failure`, 28 checks |
| Caps: 1 note/run, max 3 searches, 60s timeout, write guard, dedupe | LIVE (local) | cap test, 10 results -> at most 3 used |
| Trace JSONL per run with reason, evidence URLs, cost | LIVE (local) | `data/traces/` |
| Status page GET /, POST /note, GET /verdicts, red failure section | LIVE (on Sprite) | https://truth-desk-b6337.sprites.app/, HTTP 200, verified Nov 28 |
| Mock verdicts (fixture evidence, fixture transcripts) | SIMULATED | labelled "mock evidence, fixture supplied" on the page |
| AssemblyAI transcription via Sprites gateway | LIVE | Sample audio transcribed via gateway from inside Sprite, status completed, Nov 28 ~13:20 WAT; web notes use provided transcript, audio path is transcribeAudioUrl |
| Tavily search + quote verification via gateway | LIVE | Great Wall FALSE and Eiffel TRUE, both live, 1 search each, verified Nov 28 ~13:20 WAT |
| Pinecone claim memory via gateway | LIVE | Index truth-desk-claims (1024 dims, cosine, serverless us-east-1) created Nov 28 ~17:10 WAT; embed, upsert and query tested live from the Sprite; every filed verdict is embedded and upserted, repeats at 0.85+ are skipped |
| Live LLM wording (OpenRouter free Gemma) | WIRED NOT LIVE | `src/llm.ts`, no key, mock default, 0 calls |
| Running on a Fly.io Sprite | LIVE | Sprite `truth-desk`, org `roqeeb-salaudeen`, https://truth-desk-b6337.sprites.app/, service `web` running on port 3000, mode live, verified Nov 28 ~13:20 WAT |
| Real audio upload | LIVE | Record, upload or paste an audio URL in the web form; AssemblyAI transcribes it via the gateway in live mode, then Tavily fact-checks. In mock mode audio is refused, paste the transcript instead |

AssemblyAI, Tavily and Pinecone have all been called live from this project.

## Limitations

- In mock mode, audio notes are refused with a BLOCKED verdict, because mock has no transcriber. Live mode transcribes with AssemblyAI.
- Mock evidence is fixture-supplied and labelled as such. It is not a live fetch. The live path verifies quotes against fetched pages and drops unverified quotes.
- AssemblyAI, Tavily and Pinecone are all attached live in the Fly org, verified Nov 28, 2026 ~20:46 WAT with all three attached true via /connected. Pinecone memory is live since Nov 28 ~17:10 WAT: claims are embedded and upserted, repeats at 0.85+ are skipped. Both store and query use passage embeddings: query vs passage embeddings of the same claim score only 0.60, passage vs passage scores 1.00, unrelated claims score about 0.01. A Pinecone failure never blocks a verdict, the hash dedupe and the verdict still run.
- Short numeric claims can still misfire: "2+2=4" filed FALSE live, because a philosophy blog quote containing "cannot" counted as contradicting and numeric claims have no keywords for the stance check. That verdict was deleted from the live library and Pinecone. Negated claims can misfire the same way.
- The demo video is v3 on YouTube, https://youtu.be/x5XpX2MBzQg, 82.7 sec, 1280x720, voiced, real voice note upload, auto-transcribe, TRUE filed live. The X post is live at https://x.com/ragacrypt/status/2126762233455644918 and the Google Form was submitted Nov 28, 2026 ~20:48 WAT.

## Roadmap

- Stage 3 (done Nov 28, 2026): Sprite `truth-desk` created, code deployed, service running on the public URL, `/connected` verified.
- Stage 4 (done Nov 28, 2026): AssemblyAI, Tavily and Pinecone added, `LIVE_CONNECTORS=true` set on the Sprite, live notes run end to end, demo video recorded.
- Stage 5 (done Nov 28, 2026 ~20:48 WAT): demo v3 uploaded to YouTube, post on X tagging @flydotio, Google Form submitted. Entry in, winners Tue Dec 1.

## Env vars

See `.env.example`. Mock needs none of them. Live needs `LIVE_CONNECTORS=true` plus connector IDs, and `OPENROUTER_API_KEY` only for LLM wording.

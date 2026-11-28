# Truth Desk

**One-sentence pitch:** When you record a voice note any time, you get no check on what you claimed, so this agent transcribes it, fact-checks the claim, and files a verdict.

**One promise only:** drop a voice note, get a verified verdict, any time.

Hacksgiving 2026 entry (Fly.io). Target prize: Weird Uncle Award, $1,000 for the strangest agent. Total pool $5,000. Submissions close midnight PST Sun Nov 29, 2026, which is Mon Nov 30 09:00 WAT. Winners announced Tue Dec 1 by email.

## The problem

Voice notes are full of confident claims. Nobody checks them, so the confident version becomes the remembered version.

## The solution

A personal agent that lives on a Fly.io Sprite. You drop in a voice note any time, by recording it, uploading an audio file, or pasting an audio URL. It transcribes it (AssemblyAI connector), pulls the claim out in code, searches the web for evidence (Tavily connector), and files a verdict: TRUE, FALSE, or NO_EVIDENCE. Repeats are caught today by transcript-hash dedupe; the Pinecone connector is attached live, but pineconeUpsert is not called in the verdict pipeline yet, so memory is still the hash dedupe, not a live vector lookup. A claim with no verified evidence gets NO_EVIDENCE, never a favourable guess. A note that cannot be checked safely gets BLOCKED, also never a favourable guess.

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
demo/              DEMO-SCRIPT.md (3-minute demo, video recorded Nov 28, 2026, demo/truth-desk-demo-vo.mp4, 159.5 sec)
```

## Live demo

Live on a Fly.io Sprite: https://truth-desk-b6337.sprites.app/ (public URL, no token needed). Sprite name `truth-desk`, org `roqeeb-salaudeen`, service `web` running on port 3000, mode live. Verified Nov 28, 2026 ~16:24 WAT: `/healthz` `{"ok":true,"verdicts":8,"mode":"live"}`, `/connected` shows AssemblyAI attached true, Tavily attached true, Pinecone attached false. Status page locally: `http://localhost:3000` after `npm run serve`.

## Evidence

Re-ran Nov 28, 2026 on this VM (Node 24.22.1, `npm test`, exit 0):

- Mock test: run 1 filed 3 (note-001 TRUE, note-002 FALSE, note-003 NO_EVIDENCE, all as expected), run 2 filed 0 and skipped 3 (dedupe by transcript hash). 0 LLM calls, $0.00.
- Failure test: 24 checks passed, 0 LLM calls, $0.00. Empty transcript files BLOCKED. Missing claim (claim not in transcript) files BLOCKED. Duplicate note files 0 and skips 1. Tavily returning no results decides NO_EVIDENCE. Tavily timeout aborts in under 5 seconds instead of hanging. AssemblyAI returning 500 throws, and a live run with no AssemblyAI connector files BLOCKED. Ambiguous claim (mixed evidence) files NO_EVIDENCE. Cap test: Tavily returning 10 results uses at most 3 evidence items, at most 3 searches, at most 4 gateway calls (1 search + 3 extracts). Write guard refuses 3 outside paths. Every BLOCKED verdict JSON carries inputs, claim, evidence URLs, timestamps, decision reason and $0.00 cost, and the trace records the blocked failure.
- Local server check, Nov 28, 2026: `npm run dev` filed 3 as expected; POSTing a note whose claim is not in the transcript returned 303 and filed BLOCKED; the status page then showed 4 verdicts (TRUE, FALSE, NO_EVIDENCE, BLOCKED) with a red Failure cases section (`#DC2626`) listing the reason, and `GET /verdicts` confirmed all 4 carry reason, inputs and evidenceUrls.
- Live Sprite check, Nov 28, 2026 ~13:20 WAT: AssemblyAI and Tavily connectors added by Qeeb in the dashboard, allow_all true, verified via Sprites API list. `/connected` on the live URL shows both attached true, Pinecone false. Live Tavily verdicts: Great Wall of China visible from the Moon filed FALSE, verified evidence contradicts, 1 search, evidence from YouTube, Britannica and NASA. Eiffel Tower grows taller in summer filed TRUE, verified evidence supports, 1 search. Two live bugs found and fixed in code first: (1) live mode refused typed transcripts, now web notes use the provided transcript and AssemblyAI is only for audio; (2) live fact-check marked every Tavily result supports:true, filing a wrong TRUE for the Great Wall, fixed with a sentence-level stance check in code, wrong verdict deleted from the live library, re-run filed FALSE. AssemblyAI live: sample audio https://assembly.ai/wildfires.mp3 transcribed via the gateway from inside the Sprite, transcript id 917d39c6-6db0-4782-84b1-f4ffdef3329f, status completed, text about wildfire smoke in Canada.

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
- `npm run test:failure` runs `tests/run-failure.ts`: 24 checks covering empty transcript, missing claim, duplicate, Tavily no results, Tavily timeout, AssemblyAI failure, ambiguous claim, caps, write guard, and verdict JSON evidence. `npm test` runs both.

## Live vs simulated

| Feature | Status | Evidence |
|---|---|---|
| Transcript fixtures + claim extraction in code | LIVE (local) | `npm test`, 3/3 expected verdicts |
| Verdict logic in code, NO_EVIDENCE on no evidence | LIVE (local) | note-003, `src/factcheck.ts` |
| Failure paths file BLOCKED / NO_EVIDENCE | LIVE (local) | `npm run test:failure`, 24 checks |
| Caps: 1 note/run, max 3 searches, 60s timeout, write guard, dedupe | LIVE (local) | cap test, 10 results -> at most 3 used |
| Trace JSONL per run with reason, evidence URLs, cost | LIVE (local) | `data/traces/` |
| Status page GET /, POST /note, GET /verdicts, red failure section | LIVE (on Sprite) | https://truth-desk-b6337.sprites.app/, HTTP 200, verified Nov 28 |
| Mock verdicts (fixture evidence, fixture transcripts) | SIMULATED | labelled "mock evidence, fixture supplied" on the page |
| AssemblyAI transcription via Sprites gateway | LIVE | Sample audio transcribed via gateway from inside Sprite, status completed, Nov 28 ~13:20 WAT; web notes use provided transcript, audio path is transcribeAudioUrl |
| Tavily search + quote verification via gateway | LIVE | Great Wall FALSE and Eiffel TRUE, both live, 1 search each, verified Nov 28 ~13:20 WAT |
| Pinecone claim memory via gateway | ATTACHED, NOT USED | Connector attached true, verified Nov 28 ~16:57 WAT via /connected; pineconeUpsert is not called in the verdict pipeline, repeats are caught by transcript-hash dedupe, not a live vector lookup |
| Live LLM wording (OpenRouter free Gemma) | WIRED NOT LIVE | `src/llm.ts`, no key, mock default, 0 calls |
| Running on a Fly.io Sprite | LIVE | Sprite `truth-desk`, org `roqeeb-salaudeen`, https://truth-desk-b6337.sprites.app/, service `web` running on port 3000, mode live, verified Nov 28 ~13:20 WAT |
| Real audio upload | LIVE | Record, upload or paste an audio URL in the web form; AssemblyAI transcribes it via the gateway in live mode, then Tavily fact-checks. In mock mode audio is refused, paste the transcript instead |

AssemblyAI and Tavily have both been called live from this project. Pinecone has not.

## Limitations

- In mock mode, audio notes are refused with a BLOCKED verdict, because mock has no transcriber. Live mode transcribes with AssemblyAI.
- Mock evidence is fixture-supplied and labelled as such. It is not a live fetch. The live path verifies quotes against fetched pages and drops unverified quotes.
- AssemblyAI, Tavily and Pinecone are all attached live in the Fly org, verified Nov 28, 2026 ~16:57 WAT with all three attached true via /connected. Pinecone memory is still not used in the verdict pipeline: pineconeUpsert is not called, so repeats are caught by transcript-hash dedupe, not a live vector lookup.
- The demo video is recorded: demo/truth-desk-demo-vo.mp4, 159.5 sec, 1280x720, voiced, Eiffel TRUE live, Great Wall FALSE live, watched and verified Nov 28, 2026. It is not yet uploaded, and the X post and Google Form are not yet submitted.
- Pinecone memory is wired only: repeats are caught today by transcript-hash dedupe, not by a live vector lookup.

## Roadmap

- Stage 3 (done Nov 28, 2026 ~11:47 UTC except connectors): Sprite `truth-desk` created, code deployed, service running on the public URL, `/connected` verified, checkpoint v2. Connectors still missing.
- Stage 4: AssemblyAI and Tavily added Nov 28, 2026, `LIVE_CONNECTORS=true` set on the Sprite, live notes run end to end, demo video recorded. Pinecone skipped, Qeeb could not log in. Remaining before Mon Nov 30 09:00 WAT: upload the demo video, post on X tagging @flydotio, and submit the Google Form.

## Env vars

See `.env.example`. Mock needs none of them. Live needs `LIVE_CONNECTORS=true` plus connector IDs, and `OPENROUTER_API_KEY` only for LLM wording.

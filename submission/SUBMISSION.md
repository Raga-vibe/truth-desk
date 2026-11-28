# Hacksgiving 2026 submission pack: 2AM Truth Desk

DRAFT ONLY. Do NOT submit the Google Form and do NOT post on X without Qeeb's approval. Fill in the repo link and demo video details below once both are confirmed, then Qeeb submits.

## Fields ready to copy

- **Project name:** 2AM Truth Desk
- **One-line pitch:** Drop a wild 2am voice note, wake up to a verified verdict.
- **What it does (2 sentences):** A personal agent that lives on a Fly.io Sprite. You drop in a late-night voice note, it transcribes it, pulls the claim out in code, searches the web for evidence, and files a sober morning verdict: TRUE, FALSE, or NO_EVIDENCE. A claim with no verified evidence gets NO_EVIDENCE, never a favourable guess, and a note that cannot be checked safely gets BLOCKED.
- **Live Sprite URL:** https://truth-desk-b6337.sprites.app
- **Code link:** https://github.com/Raga-vibe/truth-desk (created Nov 28, 2026 ~16:02 WAT via the browser, public, description set; latest commit cc145698489c9146eb42aa24b6a52f2ec4589bd8, redesign with compact verdict cards, filters and collapsed evidence, verified live on GitHub). The connector cannot create repos (403 Resource not accessible by integration).
- **Repo description to set:** Drop a wild 2am voice note, wake up to a verified verdict. A personal agent on a Fly.io Sprite with AssemblyAI, Tavily and Pinecone.
- **Demo video:** ~/workspace/hacksgiving-truth-desk/demo/truth-desk-demo-vo.mp4 (voiced, 159.5 seconds, 1280x720, h264 + AAC, 5,593,582 bytes; silent version demo/truth-desk-demo.mp4, same length). Recorded live from the Sprite, voiceover one voice throughout, verified by watching: Eiffel TRUE live, Great Wall FALSE live, cat NO_EVIDENCE, red Failure cases with cheese BLOCKED, real npm test output, live verdict JSON, README live-vs-simulated table.
- **Connectors used:** AssemblyAI (LIVE, sample audio transcribed via the gateway, status completed) and Tavily (LIVE, Great Wall FALSE and Eiffel TRUE, 1 search each, verified Nov 28 ~13:20 WAT). Pinecone is NOT live: Qeeb could not log in to Pinecone, so it is wired only and repeats are caught by transcript-hash dedupe.
- **How to try it:** Open the live Sprite URL, paste a transcript and a claim that appears in it, submit, and read the verdict card with its evidence quote and reason. Or run `npm install && npm test` in the repo for the mock path.

## Evidence (verified live)

- Mock test: run 1 filed 3 (TRUE, FALSE, NO_EVIDENCE), run 2 filed 0 and skipped 3 (dedupe). 0 LLM calls, $0.00.
- Failure suite: 24 checks passed, covering empty transcript, missing claim, duplicate, Tavily no results, Tavily timeout, AssemblyAI failure, ambiguous claim, caps, and the write guard.
- Live Tavily: Great Wall of China visible from the Moon filed FALSE, verified evidence contradicts. Eiffel Tower grows taller in summer filed TRUE, verified evidence supports.
- Live AssemblyAI: sample audio transcribed via the gateway from inside the Sprite, status completed.
- `/connected` on the live URL: AssemblyAI attached true, Tavily attached true, Pinecone attached false.

## Limits (honest)

- Pinecone is not attached. The web form takes transcripts, not audio files. No LLM wording is used; verdicts are decided in code with a sentence-level stance check.

## X post draft (draft only, do NOT post)

> dropped a wild 2am voice note into my agent and woke up to a verdict: the Eiffel Tower one was TRUE, the Great Wall from the Moon one was FALSE. it checks everything now, no more confident 2am claims surviving the morning. @flydotio

Link to include with the post: the live Sprite URL and the demo video, once Qeeb approves.

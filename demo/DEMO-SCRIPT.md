# 2AM Truth Desk: demo script (3 minutes, LIVE)

Record the live Sprite at https://truth-desk-b6337.sprites.app, 1280x720, under 3 minutes. Total 180 seconds. Every claim in the narration must match what is on screen. Do not claim Pinecone is live: it is not attached. Do not claim audio upload works: the web form takes transcripts, and AssemblyAI transcription is proven live separately via the gateway sample audio.

## 0:00-0:15 The problem (15s)

Say: "You record a voice note at 2am, full of confidence. 'The Eiffel Tower grows taller in summer, I swear.' By morning nobody checks it, so the confident version becomes the remembered version."

On screen: the live status page, header "Live on a Sprite", stats strip.

## 0:15-0:45 Why existing options fail (30s)

Say: "A notes app just stores the claim. A chatbot will agree with you or invent an answer. Neither one checks anything, and neither one tells you when it could not check. Truth Desk does one thing: drop a voice note, wake up to a verified verdict, and if it cannot verify, it says so."

On screen: scroll the live verdicts. Point at the line "A claim with no verified evidence gets NO_EVIDENCE, never a favourable guess."

## 0:45-1:45 The happy path, live (60s)

Say: "Here are two notes checked live on the Sprite, through Tavily."

- Eiffel Tower grows taller in summer: verdict TRUE, verified evidence supports, 1 search. Quote about thermal expansion, 6 to 7 inches taller. 20 seconds.
- Great Wall of China is visible from the Moon: verdict FALSE, verified evidence contradicts, 1 search. Quotes from Britannica and NASA saying it is not visible from the Moon. 20 seconds.
- Neighbour's cat predicted the World Cup final: verdict NO_EVIDENCE, no quote, no guess. 20 seconds.

On screen: each live verdict card with its Live badge, evidence quote and reason line. Say out loud that the first two are live Tavily checks, not fixtures.

## 1:45-2:15 The failure case (30s)

Say: "Now the important part. What happens when it cannot check?" On the status page, show the red Failure cases section.

Show: the BLOCKED note "The moon is made of cheese" with reason "claim text not found in transcript". Say: "It does not guess. It blocks, files the reason, and shows it in red. If a connector fails, the same thing happens: the run files BLOCKED, never TRUE."

## 2:15-2:45 Evidence and results (30s)

Say: "The tests are the receipt." Show the terminal:

- `npm test`: mock run 1 filed 3, run 2 filed 0 and skipped 3, 0 LLM calls, $0.00.
- Failure suite: 24 checks passed, covering empty transcript, missing claim, duplicate, Tavily no results, Tavily timeout, AssemblyAI failure, ambiguous claim, caps, and the write guard.
- Live: AssemblyAI sample audio transcribed via the gateway, status completed. Tavily live: Great Wall FALSE, Eiffel TRUE.
- Open one live verdict JSON and point at the fields: inputs, claim, evidence URLs, timestamps, decision reason, cost $0.00.

## 2:45-3:00 Limitations and next step (15s)

Say: "Honest limits: Pinecone is not attached, the web form takes transcripts not audio files, and there is no LLM wording, the verdicts are decided in code. The Sprite, the two live connectors and the verdicts you just saw are real."

On screen: the README live-vs-simulated table, with AssemblyAI LIVE, Tavily LIVE, Pinecone WIRED NOT LIVE.

## If the live demo fails while recording

Fall back to the local mock run, labelled simulated on screen, and say so out loud. Do not claim a live connector call that did not happen.

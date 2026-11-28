# Sprite and connector path (researched Nov 28, 2026)

## What a Sprite is

A Sprite is a persistent, hardware-isolated Linux microVM on Fly.io. It keeps its filesystem between runs, sleeps to zero when idle, and gets a public URL like `https://<name>-<org>.sprites.app/`. Create one from the Fly.io dashboard or the Sprites API / CLI, then push this repo onto it and register an HTTP service (for example `sprite-env services create --http-port 8080`, as used by the Hacksgiving entry SnoreCenter).

## How connectors work (verified from Fly.io docs)

- A connector stores its credential once, in the org, encrypted. The Sprite never sees the token.
- The Sprite calls the gateway: `https://api.sprites.dev/v1/gateway/<provider>/<connection_id>/<path>`. No `Authorization` header is sent from the Sprite; the gateway authenticates the call using the Sprite's identity, checks the access policy, and forwards to the provider with the stored credential.
- Access is deny-by-default. A connector with no policy refuses every Sprite. Qeeb must allow the Truth Desk Sprite (by name, label, or all Sprites) for each connector in the dashboard.
- Discovery from inside a Sprite: `GET https://api.sprites.dev/v1/gateway/list` returns the connections visible to that Sprite, each with a `gateway_base_url`. This code uses that in `src/connectors.ts` and reports it on `GET /connected`.
- Connectors used here: AssemblyAI (transcribes recorded audio), Tavily (searches the web, extracts page content), Pinecone (reads, writes and queries vectors, plus hosted embeddings/rerank). All three were listed in Fly.io's Nov 20, 2026 changelog batch. OpenRouter is also a Sprites connector and is the fallback LLM route.

## How Fly.io signup works (verified from Fly.io docs)

Fly.io follows the auth.md spec at `https://fly.io/auth.md`. The flow:

1. The agent asks which email to use and registers with it.
2. Fly.io shows a link and a 6-digit code.
3. Qeeb opens the link, confirms his email with GitHub, Google, or an emailed link, and names the account if it is new.
4. The agent has 10 minutes after the code is entered to collect its credentials. Credentials last 24 hours and renew while the agent works.
5. A new account starts on the Free plan with $1 of credit and no card needed. The Free plan gives $5 of usage a month once a card is added, capped at 3 Machines and 3 Sprites. A card is required for the $5 monthly usage and the $30 Sprites credit.

## What Qeeb must do himself (only he can clear these)

1. Give the email to register with, then open the verification link and enter the 6-digit code. Nobody else can click that link for him.
2. Decide on the card: no card means $1 starter credit only; the $5/month Free plan needs a card on file. Do not share card details in chat.
3. In the Fly.io dashboard, add the three connectors (AssemblyAI, Tavily, Pinecone) and allow the Truth Desk Sprite to use each one. Adding a connector can require pasting the provider's own API key or an OAuth consent click, which only he can do.
4. Confirm the Sprite name and the live URL once deployed, so the submission can link it.

## What Muse can do once signup is done

- Run the auth.md registration with the email Qeeb supplies, collect the 24-hour credentials, create the Sprite, push this repo, register the HTTP service, and verify `/connected` and the live verdicts page on the Sprite URL.
- Nothing in this repo signs up for Fly.io, creates an account, or touches billing. No Fly.io signup was attempted in Stage 1.

## Stage 3 deploy (done Nov 28, 2026 ~11:47 UTC, except connectors)

- [x] Qeeb completed the auth.md claim step (email salaudeenadebayo90@gmail.com, code claimed ~12:39 WAT). Agent got 24-hour Fly + Sprites credentials, saved at `~/.fly-agent/credentials.json` (chmod 600, never committed).
- [x] Fly token verified: GraphQL 200, org slug `personal`, name Roqeeb Salaudeen. Sprites token verified: `GET /sprites` 200, org `roqeeb-salaudeen`, 0 Sprites before, running/warm limit 10.
- [x] flyctl v0.5.19 and sprite CLI installed under home (flyctl tar needed `--no-same-owner` to extract; sprite installer worked as-is).
- [x] Sprite created: `truth-desk`, id `sprite-e6685dee-5e45-47a8-a726-4961e745025e`, URL https://truth-desk-b6337.sprites.app, made public (`--url-auth public`). Note: `sprite list` intermittently returns "Service Unavailable" even though create/info/exec work; first `sprite exec` also timed out once on a cold Sprite, then worked.
- [x] Repo pushed as a tarball (no GitHub repo exists yet), `npm install` and `npm run build` clean on the Sprite (Node v24.22.1), `npm test` passed on the Sprite (mock 3 filed then 0/3 skipped, failure 24/24, 0 LLM calls), `npm run start` filed 3 fixture verdicts (TRUE, FALSE, NO_EVIDENCE, all expected).
- [x] Service `web` registered via `sprite-env services create web --cmd bash --args /home/sprite/truth-desk/serve.sh --http-port 3000`, status running. First attempt failed because the service runs from `/home/sprite`, not the project dir; the wrapper script cds into `/home/sprite/truth-desk` first.
- [x] Live URL verified from this VM: home HTTP 200 with "Morning verdicts (3)", `/healthz` `{"ok":true,"verdicts":3,"mode":"mock"}`, `/verdicts` lists the 3 mock verdicts. Checkpoint v2 created.
- [ ] AssemblyAI, Tavily, Pinecone connectors added and allowed for this Sprite. Gateway list from inside the Sprite returned HTTP 200 with `connections: []` on Nov 28: all three providers are listed as available to connect, but none is configured. This is the only remaining blocker and only Qeeb can do it in the dashboard (add connector, paste provider key or OAuth consent, allow the `truth-desk` Sprite).
- [ ] `GET /connected` on the live Sprite URL shows all three attached (currently all `attached: false`, `mode: mock-not-attached`, because live mode is off).
- [ ] `LIVE_CONNECTORS=true` set on the Sprite, one live note end to end, trace checked. Not attempted: no connector exists, so a live run would file BLOCKED.
- [ ] Demo video recorded, submission form filed before Mon Nov 30 09:00 WAT.

# Architectural Decision Records (ADRs)

This document records the major architectural choices made for **ChessDB**, including the context, decision, and trade-offs.

---

## ADR-001: Client-Side Stockfish 19 WASM Engine with 3-Worker Pool

- **Status**: Accepted
- **Context**: Analyzing full 40-to-60 move games requires evaluating 80+ positions per game. Running Stockfish natively on serverless hosts (e.g., Vercel Functions) hits execution timeouts, lacks persistent binary execution guarantees, and introduces high compute costs.
- **Decision**: Bundle the official single-threaded lite Stockfish 19 WebAssembly engine (`public/stockfish/stockfish-19-lite-single.{js,wasm}`) and execute it inside dedicated browser Web Workers (`src/lib/stockfish-client.ts`), including a 3-worker parallel analysis pool (`analyzeGamesInParallel`) for batch game analysis.
- **Consequences**:
  - Zero server-side engine compute cost and zero serverless timeout issues.
  - Works seamlessly without Cross-Origin-Opener-Policy (`COOP`) / SharedArrayBuffer header constraints because the single-threaded lite WASM build requires no pthreads.
  - Evaluation speed depends on the client CPU, mitigated by configurable analysis depth (`D10`, `D11`, `D13`) and fast depth-9/10 live sandbox evaluation.

---

## ADR-002: LibSQL (`@libsql/client`) for Local SQLite to Cloud Turso Portability

- **Status**: Accepted
- **Context**: During initial development and local solo usage, a zero-configuration embedded SQLite file (`./data/chess-coach.db`) is ideal. However, future deployment to Vercel requires a serverless-compatible persistent database without rewriting SQL queries.
- **Decision**: Use `@libsql/client` (`src/lib/db.ts`) configured via `DATABASE_URL` (defaulting to `file:./data/chess-coach.db`) and optional `DATABASE_AUTH_TOKEN`, marked in `next.config.ts` via `serverExternalPackages: ["@libsql/client"]`.
- **Consequences**:
  - Seamless local development with zero external database setup.
  - Drop-in migration to hosted Turso LibSQL in production by setting two environment variables (`DATABASE_URL` and `DATABASE_AUTH_TOKEN`).
  - Schema migrations run idempotently on cold boot via `ensureSchema()`.

---

## ADR-003: Server-Side `chess.js` Validation for All AI Board Demonstrations

- **Status**: Accepted
- **Context**: Large Language Models frequently hallucinate illegal chess moves, misread occupied squares, or skip intermediate moves when explaining middlegame plans or counter-examples.
- **Decision**: Require the Coach API (`src/app/api/coach/route.ts`) to request structured JSON board demo specifications (`demos[]`) from the LLM and deterministically replay and validate every `startFen`, SAN/UCI step, and arrow through `chess.js` on the server before returning `VerifiedCoachDemo[]` to the client. Illegal continuations are cleanly truncated or discarded.
- **Consequences**:
  - Coach Levy never animates an illegal piece move on the user's chessboard.
  - Even counter-example ("When NOT to play this") boards starting from hypothetical FENs are validated before playback.
  - Pairs cleanly with real Stockfish 19 PV lines and client-side What-If Sandbox engine evaluations injected into the LLM prompt.

---

## ADR-004: Adaptive Human-Elo Sparring Bot (`opponentAvgElo + 200`) with Real Opponent Book

- **Status**: Accepted
- **Context**: Playing against full-strength Stockfish 19 (3000+ Elo) is discouraging and unrepresentative for a ~1000 Elo club player learning King's Indian Defense (KID) and King's Indian Attack (KIA).
- **Decision**: Compute the user's real opponent average Elo and extract an empirical `opponentBook` (frequency-weighted real opponent continuations by FEN) from synced Chess.com games (`/api/adaptive-profile`). In `playHumanMove()`, prioritize real opponent book lines early, then sample from Stockfish `MultiPV=5` candidate lines weighted by a human-calibrated temperature tied to `targetTrainingElo` (default `opponentAvgElo + 200`, user-adjustable from `+0` to `+300`).
- **Consequences**:
  - Practice games closely mirror the setups, inaccuracies, and traps actually faced on Chess.com while consistently stretching the player slightly above their current rating bracket.
  - Automatically adapts upward in real time as the user's synced Chess.com rating climbs.

---

## ADR-005: Persistent SQLite Coach Chat Threads and Free What-If Sandbox Context Injection

- **Status**: Accepted
- **Context**: Previously, stepping to a different move in Game Review wiped the Coach Levy chat history, and users could not test arbitrary multi-move hypothetical variations ("what if I play X and opponent plays Y?") without leaving the review flow or relying on unverified LLM mental calculation.
- **Decision**:
  1. Persist Coach Studio conversations in SQLite (`coach_chat_messages` table, indexed by `thread_key`, accessed via `/api/coach/history`) so threads survive move navigation and page reloads across Game Review, Repertoire Lab, and Practice Coach.
  2. Add a Free What-If Sandbox mode where the user can drag both White and Black pieces freely from any game position. Stockfish 19 evaluates the resulting hypothetical line (`whatIfLine`) in ~150ms, and both `whatIfLine` and `fullGameSummary` are injected into `/api/coach` alongside up to 20 turns of conversation history.
- **Consequences**:
  - Enables long, fluid, multi-turn discussions referencing both the full game and arbitrary user-tested variations.
  - Eliminates LLM tactical hallucinations on hypothetical branches because Stockfish 19 computes the exact evaluation, best reply, and PV refutation before the LLM responds.

---

## ADR-006: Local SQLite ECO Opening Tree Replacing External Explorer API

- **Status**: Accepted
- **Context**: External opening explorer APIs (such as Lichess Explorer) enforce authentication or rate limits that degrade reliability.
- **Decision**: Seed all 3,865 ECO openings from `data/openings-raw/{a..e}.tsv` into SQLite (`openings` table) and build both the ECO Opening Explorer (`/api/openings`) and the Personal Opening Winrate Tree (`/api/opening-tree`) exclusively over local SQLite data.
- **Consequences**:
  - Instant, deterministic lookups with zero external rate-limit failures.
  - Personal winrate and blunder statistics overlay directly onto opening move branches.

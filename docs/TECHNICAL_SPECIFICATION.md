# ChessDB Technical Specification

## 1. System Overview

**ChessDB** is a full-stack personal chess study, game analysis, and adaptive opening training platform built with Next.js 16 (App Router + Turbopack), React 19, TypeScript, Tailwind CSS 4, LibSQL/SQLite (`@libsql/client`), `chess.js`, and client-side Stockfish 19 WebAssembly.

It synchronizes directly with a player's **Chess.com** account, analyzes games in parallel in the browser using Stockfish 19 WASM, extracts recurring King's Indian Defense (KID), King's Indian Attack (KIA), and Pirc Defense patterns, calibrates an adaptive human-level sparring bot (`opponentAvgElo + 200`), and powers **Coach Levy Studio** — a persistent bidirectional AI coaching workspace with a Free What-If Sandbox Board and server-verified visual board demonstrations.

---

## 2. Full-Stack Architecture

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Framework** | Next.js 16.5.3 (App Router, Turbopack) | SSR/CSR routing and REST API handlers |
| **UI & Styling** | React 19.3.1, Tailwind CSS 4.3.3, `lucide-react` | Chess.com dark charcoal aesthetic (`#302e2b`, `#262522`, `#81b64c`) |
| **Chessboard & Rules** | `react-chessboard@5.12.4`, `chess.js@1.4.0` | Interactive board rendering, legal move validation, PGN/FEN replay |
| **Chess Engine** | `stockfish@19.0.2` (single-threaded lite WASM) | Client-side 3-worker parallel analysis pool, MultiPV=5 human bot, live EvalBar |
| **Data Visualization** | `recharts@3.11.3` | Bicolor game evaluation graphs and winrate charts |
| **Database** | `@libsql/client@0.18.0` | Local SQLite (`data/chess-coach.db`) with seamless Turso LibSQL cloud portability |
| **AI Providers** | Gemini, OpenAI, Anthropic (user-selectable API key) | Coach Levy multi-turn tutoring with server-verified visual board demos |

---

## 3. Database Schema (`src/lib/db.ts`)

Schema initialization runs idempotently through `ensureSchema()` with WAL mode and foreign keys enabled.

| Table | Primary Key / Indexes | Purpose |
| :--- | :--- | :--- |
| `players` | `username` | Synced Chess.com profile, ratings snapshot, and last sync timestamp |
| `openings` | `id`, indexes on `epd`, `eco`, `family` | 3,865 seeded ECO openings from `data/openings-raw/{a..e}.tsv` |
| `games` | `id`, indexes on `(username, end_time DESC)`, `opening_family`, `structure_tag` | Synced Chess.com games, PGN, clocks, accuracy, blunder/mistake counts |
| `game_moves` | `id`, indexes on `(game_id, ply)`, `(is_user_move, classification)`, `epd_after` | Ply-by-ply Stockfish evaluations, best moves, PV lines, cp loss, and classifications |
| `drills` | `id`, `UNIQUE(move_id)`, index on `(username, next_review_at)` | Spaced-repetition blunder drills extracted automatically from analyzed games |
| `repertoire_lines` | `id`, index on `(username, system)` | User-recorded custom KID/KIA/Pirc repertoire lines |
| `lesson_progress` | `(lesson_id, username)` | Spaced-repetition completion, accuracy, and streak tracking for interactive lessons |
| `daily_puzzle_completions` | `(date_key, puzzle_id, username)` | Daily 5 KID + 5 KIA opening-to-middlegame puzzle tracking |
| `coach_memory` | `(username, topic_key)`, index on `(username, weakness_score DESC)` | Adaptive long-term weakness and mastery model updated from games, drills, and simulators |
| `opening_sim_runs` | `id` | Historical 10-Move Opening Simulator runs, accuracy, and final eval |
| `coach_chat_messages` | `id`, index `idx_coach_chat_thread(thread_key, created_at ASC)` | Persistent Coach Studio multi-turn conversations with validated `demos_json`, `fen_snapshot`, and `what_if_line` |

---

## 4. API Surface (`src/app/api/`)

| Endpoint | Methods | Responsibility |
| :--- | :--- | :--- |
| `/api/sync` | `POST` | Fetches latest monthly archives from Chess.com public API, tags KID/KIA/Pirc structures, upserts games, and updates `coach_memory` |
| `/api/games` | `GET` | Lists synced games with filtering by opening, color, time class, and analysis status |
| `/api/games/[id]` | `GET` | Returns full game metadata and ply-by-ply `game_moves` analysis |
| `/api/games/[id]/analysis` | `POST` | Persists client-side Stockfish 19 game analysis, generates spaced-repetition `drills`, and updates `coach_memory` |
| `/api/stats` | `GET` | Aggregates winrate, accuracy, blunder patterns, and KID/KIA structure metrics |
| `/api/openings` | `GET` | Searches 3,865 local ECO openings and computes local SQLite `nextBookMoves` |
| `/api/opening-tree` | `GET` | Builds personal opening move tree with user winrate, opponent frequencies, and board arrows |
| `/api/adaptive-profile` | `GET` | Computes user Elo, opponent average Elo, `targetTrainingElo` (`opponentAvgElo + 200`), and empirical `opponentBook` |
| `/api/daily-puzzles` | `GET`, `POST` | Generates 5 KID + 5 KIA daily opening-to-middlegame puzzles calibrated to user Elo and records completions |
| `/api/repertoire` | `GET`, `POST`, `DELETE` | CRUD for custom repertoire lines and opponent scout profiles |
| `/api/repertoire/progress` | `GET`, `POST` | Persists interactive lesson mastery and 10-Move Simulator run history |
| `/api/drills` | `GET`, `POST` | Serves due blunder drills and updates spaced-repetition schedules |
| `/api/coach-memory` | `GET`, `POST` | Reads and updates persistent player weakness/strength memory topics |
| `/api/coach` | `POST` | Multi-provider AI Coach Levy endpoint supporting `interactive_chat` (20-turn window, `fullGameSummary`, `whatIfLine`, 1800 max tokens, `chess.js`-verified `demos[]`, non-fatal `threadKey` auto-persistence) |
| `/api/coach/history` | `GET`, `POST`, `DELETE` | Persistent thread retrieval (latest 60 turns in chronological order), validated message insertion, and thread clearing |

---

## 5. Coach Studio Bidirectional Flow

```mermaid
flowchart LR
    U["User on Board"] -->|"Drag / Click Both Sides"| SB["Free What-If Sandbox"]
    SB -->|"Depth-10 Eval (~150ms)"| SF["Stockfish 19 WASM Worker"]
    SF -->|"WhatIfLineContext (eval, best reply, PV)"| CHAT["InteractiveCoachChat"]
    U -->|"Ask Question / Follow-Up"| CHAT
    CHAT -->|"POST /api/coach (threadKey, fullGameSummary, whatIfLine)"| API["Coach API Route"]
    API -->|"chess.js Validation"| VAL["validateWhatIfLine + validateRawAiDemos"]
    VAL -->|"Structured Prompt + 20-Turn History"| LLM["Gemini / OpenAI / Anthropic"]
    LLM -->|"Reply + VerifiedCoachDemo[]"| VAL
    VAL -->|"Non-Fatal Auto-Persist"| DB["SQLite: coach_chat_messages"]
    VAL -->|"Verified Demos + Reply"| CHAT
    CHAT -->|"Play / Step Visual Demo"| BOARD["Main Chessboard + Live EvalBar"]
```

### Core Guarantees
1. **Thread Continuity**: `InteractiveCoachChat` keys conversations by `threadKey` (`game-<id>`, `coach-<username>`, `repertoire-<username>`), persisting turns in SQLite so stepping between moves or reloading the page preserves full context.
2. **Engine-Grounded Hypotheticals**: When testing ideas in Free What-If Sandbox mode, Stockfish 19 computes exact evaluation, best reply, and PV refutation (`WhatIfLineContext`), guarded by a monotonic `sandboxEvalSeqRef` sequence counter to eliminate race conditions.
3. **Zero Hallucinated Board Moves**: `src/lib/coach-chat.ts` validates every FEN, What-If SAN sequence, and AI-proposed demo move step-by-step via `chess.js` before returning or persisting.
4. **Live Evaluation Synchronization**: `useLiveEval` recalculates the vertical `EvalBar` whenever the rendered FEN changes across Game Review (Demo, Practice, Sandbox), Practice Coach, and Repertoire Lab.

---

## 6. Application Routes

| Route | View | Primary Capabilities |
| :--- | :--- | :--- |
| `/` | Dashboard Overview | Chess.com sync, Rating/Winrate/Accuracy cards, Coach Memory panel, quick training entry points |
| `/games` | Games Archive | Searchable Chess.com history with batch 3-worker Stockfish analysis |
| `/games/[id]` | Game Review & Coach Studio | Chess.com Game Review, Move List, Eval Graph, Practice vs Stockfish, Free What-If Sandbox, Expandable Persistent Coach Chat, Visual Demo Takeover |
| `/repertoire` | KID & KIA Practice Lab | 10-Move Simulator, 5+5 Daily Puzzles, Visual Opening Map, 10 Verified Curriculum Lessons, Opponent Scout, Decision Rules, Custom Line Recorder, Coach Chat |
| `/coach` | Practice Coach | Adaptive Coach Levy (`opponentAvgElo + 200`) with Real Opponent Book, Threat Arrows, Wooden Sounds, Voice Readout, Persistent Coach Chat, Visual Demos |
| `/trainer` | Blunder Trainer | Spaced-repetition drills from real Chess.com mistakes and blunders |
| `/openings` | ECO Opening Explorer | 3,865 local ECO openings with local SQLite continuation tree |

# ChessDB

**ChessDB** is a personal chess database, Stockfish 19 analyzer, adaptive King's Indian Defense (KID) and King's Indian Attack (KIA) repertoire trainer, and interactive AI Coach Studio modeled on the Chess.com workflow.

---

## Key Capabilities

- **Automatic Chess.com Synchronization**: Syncs rated and unrated games via the public Chess.com API, auto-refreshes every 3 minutes and on tab focus (`AutoSyncProvider`), and classifies KID, KIA, Pirc, and Reti structures.
- **Client-Side Stockfish 19 WASM Pool**: Runs full-game ply-by-ply evaluation directly in the browser using a 3-worker WebAssembly pool (`public/stockfish/stockfish-19-lite-single.{js,wasm}`) with zero server engine compute cost.
- **Coach Studio Bidirectional Chat**: Persistent SQLite-backed multi-turn conversations (`coach_chat_messages`) with Coach Levy across **Game Review**, **Repertoire Lab**, and **Practice Coach**. Expandable full-height chat mode preserves history across move navigation and page reloads.
- **Free What-If Sandbox Board**: Drag or click pieces freely for both White and Black from any game position to test hypothetical variations. Stockfish 19 evaluates the exact line in real time and injects the verified evaluation, best reply, and PV refutation directly into Coach Levy's context.
- **Server-Verified Visual Board Demonstrations**: Coach Levy can animate tactical plans and counter-example ("When NOT to play") positions directly on the main chessboard, with every move deterministically verified through `chess.js`.
- **Adaptive Human-Elo Sparring (`opponentAvgElo + 200`)**: Calibrates practice opponents automatically to your real Chess.com opponent rating plus a configurable offset (`+0` to `+300`), combining a real opponent opening book with Stockfish `MultiPV=5` human move sampling.
- **KID & KIA Practice Lab**: Includes a 10-Move Opening Simulator, 5 KID + 5 KIA Daily Opening-to-Middlegame Puzzles, Visual Opening Winrate Map, 10 interactive curriculum lessons, Opponent Scout, Decision Rules, and Custom Line Recorder.
- **Persistent Coach Memory & Blunder Trainer**: Tracks recurring opening and middlegame weaknesses in SQLite (`coach_memory`) and builds spaced-repetition drills (`drills`) from real game blunders.
- **Authentic Chess.com Audio & Visual Parity**: Features custom Chess.com SVG move classification badges, live-synced `EvalBar`, threat arrows toggle, wooden piece audio effects, and optional Coach Levy voice readout.

---

## Tech Stack

- **Frontend**: Next.js 16 (App Router, Turbopack), React 19, TypeScript, Tailwind CSS 4, `react-chessboard`, `recharts`, `lucide-react`
- **Chess Logic & Engine**: `chess.js`, `stockfish` 19 WASM (single-threaded lite)
- **Database**: `@libsql/client` (local SQLite `./data/chess-coach.db`, portable to Turso LibSQL in production)
- **AI Coaching**: Bring-your-own API key for Gemini, OpenAI, or Anthropic (configured in-app or via environment variables)

---

## Quick Start

```bash
# 1. Install dependencies
pnpm install

# 2. Configure optional environment variables
cp .env.example .env.local

# 3. Start local development server
PORT=3005 pnpm run dev
```

Open [http://localhost:3005](http://localhost:3005), enter your Chess.com username in the Dashboard sync bar, and click **Sync**. The database schema and 3,865 ECO openings initialize automatically on first request.

---

## Engineering and Governance Documentation

All architecture, governance, incident history, and deployment procedures live in `docs/`:

- [AI Governance Protocol](docs/AI_GOVERNANCE_PROTOCOL.md)
- [Technical Specification](docs/TECHNICAL_SPECIFICATION.md)
- [Architectural Decision Records (ADRs)](docs/ARCHITECTURAL_DECISION_RECORDS.md)
- [Engineering Incidents Log (STAR)](docs/ENGINEERING_INCIDENTS_LOG.md)
- [Deployment Runbook](docs/DEPLOYMENT_RUNBOOK.md)

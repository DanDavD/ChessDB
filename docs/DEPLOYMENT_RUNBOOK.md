# ChessDB Deployment and Operations Runbook

## 1. Prerequisites

- **Node.js**: v20.x or newer
- **Package Manager**: `pnpm` (v10+ recommended; repo specifies `pnpm@12.21.0`)
- **Browser**: Modern Chromium, Firefox, or Safari with WebAssembly and Web Workers enabled (required for client-side Stockfish 19 WASM).

---

## 2. Local Development Setup

### 2.1 Clone and Install

```bash
git clone https://github.com/DanDavD/ChessDB.git
cd ChessDB
pnpm install
```

### 2.2 Environment Configuration

Copy `.env.example` to `.env.local`:

```bash
cp .env.example .env.local
```

Default local SQLite requires no external database setup (`DATABASE_URL=file:./data/chess-coach.db`).
AI Coach API keys (Gemini, OpenAI, or Anthropic) can be configured either:
- In the browser via the **Coach IA Settings** modal (stored in `localStorage`), or
- As server environment variables (`GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`) in `.env.local`.

### 2.3 Run Development Server

```bash
PORT=3005 pnpm run dev
```

On first API request, `ensureSchema()` automatically creates `data/chess-coach.db`, initializes all schema tables, and seeds the 3,865 ECO openings from `data/openings-raw/{a..e}.tsv`.

### 2.4 Sync Chess.com Account

1. Open `http://localhost:3005`.
2. Enter your Chess.com username (e.g. `SeriousDaniel`) in the Dashboard sync bar and click **Sync**.
3. `AutoSyncProvider` automatically refreshes recent games every 3 minutes and on browser tab focus.

---

## 3. Verification and Production Build Commands

Run before every pull request or deployment:

```bash
# Production build and strict TypeScript check
pnpm run build

# ESLint verification
pnpm run lint
```

### API Health Smoke Checks (with server running on port 3005)

```bash
curl -sf http://localhost:3005/api/openings?q=King | head -c 200
curl -sf "http://localhost:3005/api/coach-memory?username=seriousdaniel" | head -c 200
curl -sf "http://localhost:3005/api/daily-puzzles?username=seriousdaniel" | head -c 200
curl -sf "http://localhost:3005/api/coach/history?threadKey=smoke-test" | head -c 200
```

---

## 4. Cloud Production Deployment (Vercel + Turso LibSQL)

Because Vercel serverless functions have an ephemeral filesystem, local SQLite files (`file:./data/chess-coach.db`) do not persist across deployments. Use **Turso** (hosted LibSQL) in production:

1. **Provision Turso Database**:
   ```bash
   turso db create chessdb-prod
   turso db show chessdb-prod --url
   turso db tokens create chessdb-prod
   ```
2. **Configure Vercel Environment Variables**:
   - `DATABASE_URL`: `libsql://<your-db>.turso.io`
   - `DATABASE_AUTH_TOKEN`: `<your-turso-token>`
   - Optional server-side defaults: `GEMINI_API_KEY`, `OPENAI_API_KEY`, or `ANTHROPIC_API_KEY`.
3. **Deploy to Vercel**:
   - Connect the `DanDavD/ChessDB` GitHub repository in Vercel.
   - Framework Preset: **Next.js**.
   - Build Command: `pnpm run build`.
   - Install Command: `pnpm install`.
4. **Verify Static Assets**:
   - Confirm `public/stockfish/stockfish-19-lite-single.js` and `public/stockfish/stockfish-19-lite-single.wasm` are served with HTTP 200.
   - Confirm `public/sounds/*.mp3` assets load cleanly.

---

## 5. Troubleshooting

### Port 3005 Already in Use

```bash
lsof -ti :3005 | xargs kill -9
PORT=3005 pnpm run dev
```

### Reset Local Database (Non-Destructive Re-Sync)

If you need a clean local SQLite database:

```bash
rm -f data/chess-coach.db data/chess-coach.db-wal data/chess-coach.db-shm
```

Restart the server and click **Sync** on the Dashboard; all tables and the 3,865 ECO openings will be recreated automatically.

### Stockfish Worker Fails to Initialize

Verify both files exist in `public/stockfish/`:
- `public/stockfish/stockfish-19-lite-single.js`
- `public/stockfish/stockfish-19-lite-single.wasm`

They are copied from `node_modules/stockfish/bin/` and committed to `public/stockfish/` so Next.js serves them directly.

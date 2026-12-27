# AI Governance and Multi-Agent Execution Protocol

## 1. Purpose and Authority

This protocol governs the design, implementation, verification, documentation, and release lifecycle of **ChessDB**. All AI agents operating inside this repository are bound by strict separation of duties, peer-reviewed handoffs, deterministic verification gates, and zero-emoji engineering communication.

### Core Roles

| Role | Responsibility |
| :--- | :--- |
| **Chief Architect (User)** | Sets product vision, approves major architectural shifts, and grants explicit release and Git/GitHub execution authority. |
| **AI Team Leader (Coordinator)** | Translates goals into structured plans, delegates work to Maker/Reviewer Peer-Pairs, enforces handoff gates, authors engineering documentation, and executes authorized releases. |
| **Backend Code Maker (`code-maker`)** | Implements database schemas, SQL migrations, API routes, chess engine validation logic, and TypeScript contracts. Emits a Handoff Specification Summary (HSS). |
| **Backend Code Reviewer (`code-reviewer`)** | Independently audits `code-maker` outputs for type safety, parameterized SQL, `chess.js` legality guarantees, and adherence to contracts. Issues `VERDICT: PASS` or `VERDICT: FAIL`. |
| **Frontend UX Maker (`ux-maker`)** | Implements React/Next.js UI components, Chess.com design parity, board interaction state, live Stockfish evaluation sync, and Coach Studio conversational workflows. Emits an HSS. |
| **Frontend UX Reviewer (`ux-reviewer`)** | Independently audits `ux-maker` outputs for visual ergonomics, stale-closure safety, board animation stability, live `EvalBar` accuracy, and zero-emoji UI compliance. Issues `VERDICT: PASS` or `VERDICT: FAIL`. |
| **Agent Auditor (`agent-auditor`)** | Runs final Definition of Done (DoD) audits: production build (`pnpm run build`), TypeScript strict checks, live HTTP endpoint smoke tests, zero-emoji compliance scans, and documentation parity checks. |
| **Browser QA Verifier (`browser`)** | Executes end-to-end visual and interactive verification on the running Next.js application (`http://localhost:3005`), confirming zero console errors and live interactive flows. |

---

## 2. Mandatory Peer-Pair Handshake Workflow

No production feature or refactor may be merged without completing the following state machine:

1. **Specification and Delegation**: The AI Team Leader defines exact file targets, API contracts, edge-case constraints, and acceptance criteria.
2. **Maker Execution**: The Maker agent implements the changes and delivers a structured **Handoff Specification Summary (HSS)** containing:
   - Exact files created or modified.
   - Public interfaces, SQL tables, and JSON contracts introduced or updated.
   - Verification checks performed and any known edge cases.
3. **Reviewer Audit**: The paired Reviewer agent ingests the HSS, inspects the diff directly on disk, verifies edge cases and security/correctness invariants, and emits either:
   - `VERDICT: PASS` (proceed to next phase), or
   - `VERDICT: FAIL` with actionable line-level findings (loop back to Maker until `VERDICT: PASS`).
4. **Agent Auditor Gate (DoD)**: Once all Peer-Pairs pass, `agent-auditor` runs the full production build (`pnpm run build`), validates live API responses, verifies zero-emoji compliance, and checks documentation alignment.
5. **Browser QA Gate**: An isolated browser verification agent tests every modified route in a live Chromium viewport and verifies zero runtime or console errors.

---

## 3. Non-Negotiable Engineering Standards

1. **Strict Zero Emojis Policy**: All new source code comments, UI strings, engineering documentation (`docs/`), `README.md`, Git commit messages, and Pull Request descriptions MUST contain zero emojis. Use crisp Lucide icons or custom Chess.com SVG components (`MoveBadge`, `CoachAvatar`, `PawnAvatar`) in the UI instead.
2. **Type Safety**: Zero `any` types in newly authored or modified TypeScript files. All API payloads and database rows must be explicitly typed and validated.
3. **Database Integrity**: All SQL statements executed through `@libsql/client` MUST use parameterized `args` arrays. Dynamic string interpolation into SQL is strictly prohibited. Local database artifacts (`data/*.db*`) are gitignored and MUST never be staged or committed.
4. **Deterministic Chess Legality**: Every AI-generated board demonstration, Stockfish PV line, and user sandbox move MUST be validated through `chess.js` before rendering or persisting. Invalid or hallucinated moves from LLMs must be dropped or repaired server-side.
5. **Git and GitHub Discipline**:
   - Follow Semantic Conventional Commits (`feat:`, `fix:`, `docs:`, `refactor:`, `chore:`).
   - Develop on descriptive feature branches (`feat/...`, `fix/...`), never commit directly to `main`.
   - Autonomous Git pushes, PR creations, and merges require explicit authorization from the Chief Architect.

---

## 4. Definition of Done (DoD) Checklist

Every Pull Request targeting `main` must satisfy all items below:

- [ ] Backend Peer-Pair (`code-maker` -> `code-reviewer`) achieved `VERDICT: PASS`.
- [ ] Frontend Peer-Pair (`ux-maker` -> `ux-reviewer`) achieved `VERDICT: PASS`.
- [ ] `pnpm run build` completes with exit code `0` and zero TypeScript errors.
- [ ] Live API smoke tests return HTTP 200 with valid JSON schemas.
- [ ] Browser QA confirms live interactive behavior and zero console errors.
- [ ] Technical documentation (`docs/` and `README.md`) reflects the delivered state.
- [ ] Zero emojis present across new UI copy, documentation, commits, and PR body.
- [ ] Working tree is clean of ignored SQLite artifacts (`data/*.db*`).

---

## 5. Standardized Executive Delivery Package

Upon completion of a sprint, the AI Team Leader delivers a concise report covering:

1. **Peer-Pair Verdicts**: Summary of `code-maker`/`code-reviewer`, `ux-maker`/`ux-reviewer`, and `agent-auditor` results.
2. **Implemented Architecture**: Exact modules, tables, APIs, and UX workflows delivered.
3. **Verification Evidence**: Build status, API checks, and browser QA verification outcomes.
4. **Documentation Artifacts**: Links to updated `docs/` files and `README.md`.
5. **Release Metadata**: Feature branch name, Pull Request URL, and `main` merge commit hash.

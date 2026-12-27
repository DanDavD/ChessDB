# Engineering Incidents Log

This log documents production and development incidents encountered during the engineering of **ChessDB**, structured using the **STAR** framework (Situation, Task, Action, Result) to preserve institutional knowledge and prevent regressions.

---

## INC-001: SQLite Double-Quote String Literal Failure on ECO Search

- **Severity**: High (HTTP 500 on `/api/openings`)
- **Component**: `src/app/api/openings/route.ts`
- **Situation**: Querying `/api/openings` with strings containing apostrophes (such as `King's Indian Defense`) caused `@libsql/client` / SQLite to fail with HTTP 500 because double quotes were used around SQL string literals in a filter clause, which SQLite interprets as column identifiers.
- **Task**: Ensure all ECO opening searches handle apostrophes and arbitrary user search queries safely without SQL syntax errors or injection risks.
- **Action**: Replaced interpolated double-quoted string literals with properly escaped single-quoted literals and parameterized `args` bindings across opening search queries.
- **Result**: Queries for `King's Indian Defense`, `King's Indian Attack`, and `Pirc Defense` return HTTP 200 consistently across all 3,865 seeded ECO openings.

---

## INC-002: Lichess Opening Explorer HTTP 401 Breaking Repertoire Exploration

- **Severity**: Medium (External API dependency failure)
- **Component**: `src/app/api/openings/route.ts`, `src/app/openings/page.tsx`
- **Situation**: Requests to `https://explorer.lichess.ovh/lichess` returned HTTP 401 Unauthorized, breaking next-move repertoire exploration in the ECO Explorer.
- **Task**: Remove fragile unauthenticated third-party API dependencies for opening tree lookups and deliver instant, reliable local continuations.
- **Action**: Built a 100% local SQLite Opening Book Tree (`nextBookMoves`) directly over the 3,865 ECO opening records in `openings`, computing next legal continuations and branch counts server-side.
- **Result**: Zero external network dependency for opening exploration, sub-20ms local query latency, and 100% offline resilience.

---

## INC-003: Chessboard Piece-Flying and Delayed Knight Jump Glitches

- **Severity**: Medium (Visual UX defect)
- **Component**: `src/app/repertoire/page.tsx`, `src/app/coach/page.tsx`, `src/app/games/[id]/page.tsx`
- **Situation**: Switching between lessons, daily puzzles, or simulator sessions caused pieces (notably knights) to fly across unrelated squares or jump backwards one second after loading a new board position.
- **Task**: Guarantee clean, instant board transitions with zero stale timers or cross-position animation artifacts.
- **Action**:
  1. Introduced a monotonically increasing `boardResetKey` (`key={boardResetKey}`) on `<Chessboard>` so switching contexts remounts the board cleanly instead of tweening unrelated FEN states.
  2. Centralized auto-reply timers inside `autoTimerRef` and invoked `clearTimeout(autoTimerRef.current)` on every mode or position transition.
  3. Added a `sessionRef` generation counter to discard stale async Stockfish evaluations if the user switched presets mid-calculation.
  4. Pre-applied leading opponent setup moves synchronously before mounting puzzle/lesson positions.
- **Result**: Board switches are instantaneous and deterministic with zero delayed knight jumps or race-condition overwrites.

---

## INC-004: Infinite Refetch Loop in OpeningMapPanel

- **Severity**: High (Client render loop and continuous API polling)
- **Component**: `src/components/OpeningMapPanel.tsx`, `src/app/repertoire/page.tsx`
- **Situation**: Passing an inline callback `onArrowsUpdate={(arr) => setBoardArrows(arr)}` into `OpeningMapPanel` invalidated `useCallback` dependencies on every render, causing continuous `/api/opening-tree` refetches.
- **Task**: Stabilize the arrow update contract between `OpeningMapPanel` and the Repertoire Lab board without losing live arrow synchronization.
- **Action**: Stored the callback in a stable `onArrowsRef` ref inside `OpeningMapPanel.tsx` and passed the stable React state setter `setBoardArrows` directly from `repertoire/page.tsx`.
- **Result**: Opening tree queries execute strictly once per move or color change, eliminating redundant network requests and UI jitter.

---

## INC-005: Duplicate React Key Warning on Hint Arrows

- **Severity**: Low (React console warning)
- **Component**: `src/app/repertoire/page.tsx`, `src/app/coach/page.tsx`, `src/app/games/[id]/page.tsx`
- **Situation**: Requesting a hint when a strategic pattern arrow already existed between the same `startSquare` and `endSquare` caused `react-chessboard` to emit duplicate React key warnings.
- **Task**: Prevent duplicate arrow coordinates from ever being passed to `<Chessboard>`.
- **Action**: Added coordinate deduplication (`startSquare` + `endSquare`) whenever merging hint, threat, and curriculum/demo arrows.
- **Result**: Zero React duplicate-key warnings across all board views.

---

## INC-006: Floating Move Classification Badge on Empty Square After Undo

- **Severity**: Medium (Visual UX defect reported by Chief Architect)
- **Component**: `src/app/repertoire/page.tsx`, `src/app/coach/page.tsx`, `src/app/games/[id]/page.tsx`
- **Situation**: After playing an inaccurate move and clicking Undo (or after automatic mistake rollback in the 10-Move Simulator), the orange `?` `MoveBadge` remained floating over the now-empty destination square.
- **Task**: Ensure move classification badges render only when a piece occupies the square and clear immediately on Undo, auto-rollback, or board reset.
- **Action**: Updated `squareRenderer` to require `Boolean(piece)` before rendering `<MoveBadge />` and cleared `lastBadge` explicitly on Undo, auto-undo, reset, and mode switches.
- **Result**: Floating badges never appear on empty squares.

---

## INC-007: Corrupted 14-Byte Symlink Placeholder for Check Audio

- **Severity**: Low (Missing audio cue on check)
- **Component**: `public/sounds/`, `src/lib/chess-sounds.ts`
- **Situation**: `public/sounds/Check.mp3` was a 14-byte symlink placeholder (`Move.mp3`) from upstream assets rather than a valid MP3 binary, causing check sound playback to fail silently.
- **Task**: Deliver an unmistakable, satisfying check sound using verified local audio binaries.
- **Action**: Removed the invalid 14-byte `Check.mp3` file and implemented check audio in `src/lib/chess-sounds.ts` by layering the verified `Capture.mp3` and `GenericNotify.mp3` assets.
- **Result**: Every move, capture, castle, check, and promotion triggers clean wooden chess sound effects with zero broken audio requests.

---

## INC-008: Stale Evaluation Bar on Undo, Reset, and Mode Switch

- **Severity**: Medium (Data accuracy UX defect reported by Chief Architect)
- **Component**: `src/lib/use-live-eval.ts`, `src/app/coach/page.tsx`, `src/app/repertoire/page.tsx`, `src/app/games/[id]/page.tsx`
- **Situation**: The vertical `EvalBar` retained the previous Stockfish evaluation whenever the user clicked Undo, Reset, or switched between training boards.
- **Task**: Guarantee the `EvalBar` always reflects the live Stockfish 19 evaluation of the exact currently rendered FEN.
- **Action**: Created the `useLiveEval(fen, enabled, depth)` hook with debounced evaluation and request-ID cancellation, wiring it into Practice Coach, Repertoire Lab, and Game Review (during active Demo, Practice, and Sandbox modes).
- **Result**: The `EvalBar` automatically recalculates and updates smoothly after every move, undo, reset, demo step, or hypothetical sandbox drag.

---

## INC-009: Block-Scoped `parsedPlies` Ordering Error in Game Review

- **Severity**: Low (Build-time TypeScript error)
- **Component**: `src/app/games/[id]/page.tsx`
- **Situation**: A `useEffect` hook referencing `parsedPlies` was declared above the `useMemo` defining `parsedPlies`, causing a TypeScript block-scoped variable compilation error.
- **Task**: Restore clean TypeScript compilation without altering lifecycle behavior.
- **Action**: Reordered the `useEffect` declaration directly below `parsedPlies = useMemo(...)`.
- **Result**: `pnpm run build` compiled cleanly with zero TypeScript errors.

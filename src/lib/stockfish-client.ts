'use client';

import { Chess } from 'chess.js';
import {
  classifyMove,
  cpToWinPercent,
  detectGamePhase,
  extractClockSecondsFromPgn,
  fenToEpd,
  moveAccuracyFromWinLoss,
  uciToSan,
} from './chess-utils';
import type { GameMoveRecord } from './types';

export interface PositionEval {
  cp: number; // White's perspective in centipawns
  mate: number | null; // White's perspective (+N white mates in N, -N black mates in N)
  bestMove: string | null;
  pv: string | null;
  depth: number;
}

class StockfishEngine {
  private worker: Worker | null = null;
  private readyPromise: Promise<void> | null = null;
  private busy: Promise<unknown> = Promise.resolve();

  private ensureWorker(): Promise<void> {
    if (this.readyPromise) return this.readyPromise;

    this.readyPromise = new Promise<void>((resolve, reject) => {
      try {
        const w = new Worker('/stockfish/stockfish-19-lite-single.js');
        this.worker = w;

        let uciOk = false;
        const onMsg = (e: MessageEvent) => {
          const line = typeof e.data === 'string' ? e.data : String(e.data ?? '');
          if (line.includes('uciok') && !uciOk) {
            uciOk = true;
            w.postMessage('setoption name Threads value 1');
            w.postMessage('setoption name Hash value 32');
            w.postMessage('isready');
          } else if (line.includes('readyok')) {
            w.removeEventListener('message', onMsg);
            resolve();
          }
        };

        w.addEventListener('message', onMsg);
        w.addEventListener('error', (err) => {
          reject(new Error(`Stockfish Worker error: ${err.message || 'failed to load'}`));
        });
        w.postMessage('uci');
      } catch (err) {
        reject(err);
      }
    });

    return this.readyPromise;
  }

  public evaluate(fen: string, depth = 12): Promise<PositionEval> {
    // Queue evaluations sequentially on the single worker
    const task = this.busy.then(() => this._evaluateImmediate(fen, depth));
    this.busy = task.catch(() => {});
    return task;
  }

  /**
   * Plays a human-like move calibrated to `targetElo` (e.g. opponentAvgElo + 200 = ~1200 Elo).
   * 1. First checks `opponentBook` built from your actual Chess.com opponents' habits.
   * 2. Otherwise queries Stockfish MultiPV=5 at Elo-scaled depth and samples a natural human move
   *    (so a 1000-Elo player can actually beat a 1200-Elo bot instead of facing 3600 Stockfish!).
   */
  public playHumanMove(
    fen: string,
    targetElo: number,
    opponentBook?: Record<string, { uci: string; weight: number }[]>
  ): Promise<{ uci: string | null; cp: number; mate: number | null; fromOpponentBook: boolean }> {
    const task = this.busy.then(() => this._playHumanMoveImmediate(fen, targetElo, opponentBook));
    this.busy = task.catch(() => {});
    return task;
  }

  private async _playHumanMoveImmediate(
    fen: string,
    targetElo: number,
    opponentBook?: Record<string, { uci: string; weight: number }[]>
  ): Promise<{ uci: string | null; cp: number; mate: number | null; fromOpponentBook: boolean }> {
    try {
      const chess = new Chess(fen);
      if (chess.isGameOver()) {
        return { uci: null, cp: 0, mate: null, fromOpponentBook: false };
      }

      // 1. Check real Chess.com opponent opening book (80% probability to mimic real opponents!)
      if (opponentBook) {
        const epd = fenToEpd(fen);
        const candidates = opponentBook[epd];
        if (candidates && candidates.length > 0 && Math.random() < 0.8) {
          const totalW = candidates.reduce((s, c) => s + c.weight, 0);
          let r = Math.random() * totalW;
          for (const c of candidates) {
            r -= c.weight;
            if (r <= 0) {
              // Verify legal
              const test = new Chess(fen);
              try {
                const m = test.move({
                  from: c.uci.slice(0, 2),
                  to: c.uci.slice(2, 4),
                  promotion: c.uci.length > 4 ? c.uci[4] : 'q',
                });
                if (m) {
                  const quickEval = await this._evaluateImmediate(fen, 8);
                  return {
                    uci: c.uci,
                    cp: quickEval.cp,
                    mate: quickEval.mate,
                    fromOpponentBook: true,
                  };
                }
              } catch {
                // fall through to engine
              }
              break;
            }
          }
        }
      }
    } catch {
      return { uci: null, cp: 0, mate: null, fromOpponentBook: false };
    }

    await this.ensureWorker();
    const w = this.worker!;
    const turn = fen.split(' ')[1] === 'b' ? 'b' : 'w';

    // Calibrate search depth & candidate spread strictly to targetElo
    const depth =
      targetElo < 950
        ? 4
        : targetElo < 1250
          ? 5
          : targetElo < 1500
            ? 6
            : targetElo < 1800
              ? 8
              : 11;

    const candidates = await new Promise<{ uci: string; moverCp: number; whiteCp: number; whiteMate: number | null }[]>((resolve) => {
      const pvMap = new Map<number, { uci: string; moverCp: number; whiteCp: number; whiteMate: number | null }>();
      let finished = false;

      const finish = () => {
        if (finished) return;
        finished = true;
        w.removeEventListener('message', handler);
        w.postMessage('setoption name MultiPV value 1');
        const sorted = Array.from(pvMap.entries())
          .sort((a, b) => a[0] - b[0])
          .map(([, val]) => val);
        resolve(sorted);
      };

      const timeout = setTimeout(() => {
        w.postMessage('stop');
        finish();
      }, 8000);

      const handler = (e: MessageEvent) => {
        const line = typeof e.data === 'string' ? e.data : String(e.data ?? '');
        if (line.startsWith('info ') && line.includes(' multipv ') && line.includes(' pv ')) {
          const mpvMatch = line.match(/\bmultipv (\d+)/);
          const cpMatch = line.match(/\bscore cp (-?\d+)/);
          const mateMatch = line.match(/\bscore mate (-?\d+)/);
          const pvMatch = line.match(/\bpv ([a-h][1-8][a-h][1-8][qrbn]?)/);
          if (mpvMatch && pvMatch) {
            const idx = parseInt(mpvMatch[1], 10);
            const uci = pvMatch[1];
            let moverCp = 0;
            let whiteCp = 0;
            let whiteMate: number | null = null;
            if (cpMatch) {
              moverCp = parseInt(cpMatch[1], 10);
              whiteCp = turn === 'w' ? moverCp : -moverCp;
            } else if (mateMatch) {
              const rawMate = parseInt(mateMatch[1], 10);
              moverCp = rawMate > 0 ? 10000 : -10000;
              whiteMate = turn === 'w' ? rawMate : -rawMate;
              whiteCp = whiteMate > 0 ? 10000 : -10000;
            }
            pvMap.set(idx, { uci, moverCp, whiteCp, whiteMate });
          }
        } else if (line.startsWith('bestmove ')) {
          clearTimeout(timeout);
          const parts = line.split(/\s+/);
          if (pvMap.size === 0 && parts[1] && parts[1] !== '(none)') {
            pvMap.set(1, { uci: parts[1], moverCp: 0, whiteCp: 0, whiteMate: null });
          }
          finish();
        }
      };

      w.addEventListener('message', handler);
      w.postMessage('setoption name MultiPV value 5');
      w.postMessage(`position fen ${fen}`);
      w.postMessage(`go depth ${depth}`);
    });

    if (candidates.length === 0) {
      return { uci: null, cp: 0, mate: null, fromOpponentBook: false };
    }

    const best = candidates[0];
    // Pick a human move according to Elo band
    const maxAllowedDrop =
      targetElo <= 950
        ? 260
        : targetElo <= 1150
          ? 200
          : targetElo <= 1350
            ? 145
            : targetElo <= 1600
              ? 90
              : targetElo <= 1900
                ? 45
                : 15;

    const topMoveProb =
      targetElo <= 950
        ? 0.4
        : targetElo <= 1150
          ? 0.5
          : targetElo <= 1350
            ? 0.62
            : targetElo <= 1600
              ? 0.74
              : targetElo <= 1900
                ? 0.86
                : 0.96;

    // Never pass up an obvious mate-in-1 if Elo >= 1000
    if (best.moverCp >= 9999 && targetElo >= 1000) {
      return { uci: best.uci, cp: best.whiteCp, mate: best.whiteMate, fromOpponentBook: false };
    }

    if (Math.random() < topMoveProb || candidates.length === 1) {
      return { uci: best.uci, cp: best.whiteCp, mate: best.whiteMate, fromOpponentBook: false };
    }

    // Otherwise sample among realistic human inaccuracies (2nd..5th best within maxAllowedDrop)
    const plausible = candidates
      .slice(1)
      .filter((c) => best.moverCp - c.moverCp <= maxAllowedDrop);

    const chosen =
      plausible.length > 0
        ? plausible[Math.floor(Math.random() * plausible.length)]
        : best;

    return {
      uci: chosen.uci,
      cp: best.whiteCp,
      mate: best.whiteMate,
      fromOpponentBook: false,
    };
  }

  private async _evaluateImmediate(fen: string, depth: number): Promise<PositionEval> {
    // Handle terminal positions without asking Stockfish
    try {
      const chess = new Chess(fen);
      if (chess.isCheckmate()) {
        const whiteMated = chess.turn() === 'w';
        return {
          cp: whiteMated ? -10000 : 10000,
          mate: whiteMated ? -0 : 0,
          bestMove: null,
          pv: null,
          depth,
        };
      }
      if (chess.isDraw() || chess.isStalemate()) {
        return { cp: 0, mate: null, bestMove: null, pv: null, depth };
      }
    } catch {
      // fall through
    }

    await this.ensureWorker();
    const w = this.worker!;
    const turn = fen.split(' ')[1] === 'b' ? 'b' : 'w';

    return new Promise<PositionEval>((resolve) => {
      let latestCp = 0;
      let latestMate: number | null = null;
      let latestPv: string | null = null;
      let latestDepth = 0;
      let finished = false;

      const timeout = setTimeout(() => {
        if (!finished) {
          finished = true;
          w.removeEventListener('message', handler);
          w.postMessage('stop');
          resolve({
            cp: latestCp,
            mate: latestMate,
            bestMove: latestPv ? latestPv.split(' ')[0] : null,
            pv: latestPv,
            depth: latestDepth,
          });
        }
      }, 15000);

      const handler = (e: MessageEvent) => {
        const line = typeof e.data === 'string' ? e.data : String(e.data ?? '');

        if (line.startsWith('info ') && line.includes(' score ')) {
          const depthMatch = line.match(/\bdepth (\d+)/);
          const cpMatch = line.match(/\bscore cp (-?\d+)/);
          const mateMatch = line.match(/\bscore mate (-?\d+)/);
          const pvMatch = line.match(/\bpv (.+)$/);

          if (depthMatch) {
            latestDepth = parseInt(depthMatch[1], 10);
          }
          if (cpMatch) {
            const rawCp = parseInt(cpMatch[1], 10);
            latestCp = turn === 'w' ? rawCp : -rawCp;
            latestMate = null;
          } else if (mateMatch) {
            const rawMate = parseInt(mateMatch[1], 10);
            latestMate = turn === 'w' ? rawMate : -rawMate;
            latestCp = latestMate > 0 ? 10000 : -10000;
          }
          if (pvMatch) {
            latestPv = pvMatch[1].trim();
          }
        } else if (line.startsWith('bestmove ')) {
          if (finished) return;
          finished = true;
          clearTimeout(timeout);
          w.removeEventListener('message', handler);
          const parts = line.split(/\s+/);
          const bestMove = parts[1] && parts[1] !== '(none)' ? parts[1] : null;
          resolve({
            cp: latestCp,
            mate: latestMate,
            bestMove,
            pv: latestPv,
            depth: latestDepth,
          });
        }
      };

      w.addEventListener('message', handler);
      w.postMessage('ucinewgame');
      w.postMessage(`position fen ${fen}`);
      w.postMessage(`go depth ${depth}`);
    });
  }

  public terminate() {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
      this.readyPromise = null;
    }
  }
}

let sharedEngine: StockfishEngine | null = null;

export function getStockfishEngine(): StockfishEngine {
  if (!sharedEngine) {
    sharedEngine = new StockfishEngine();
  }
  return sharedEngine;
}

export interface AnalyzeGameResult {
  sfAccuracy: number;
  blundersCount: number;
  mistakesCount: number;
  inaccuraciesCount: number;
  moves: GameMoveRecord[];
}

export async function analyzeGameWithStockfish(
  game: { id: string; pgn: string; userColor: 'white' | 'black' },
  options?: {
    depth?: number;
    engineOverride?: StockfishEngine;
    onProgress?: (percent: number, ply: number, totalPlies: number) => void;
    signal?: AbortSignal;
  }
): Promise<AnalyzeGameResult> {
  const depth = options?.depth ?? 12;
  const chess = new Chess();
  chess.loadPgn(game.pgn);
  const history = chess.history({ verbose: true });
  const clocks = extractClockSecondsFromPgn(game.pgn);

  // Replay game to gather every FEN
  const replay = new Chess();
  const fens: string[] = [replay.fen()];
  for (const m of history) {
    replay.move(m);
    fens.push(replay.fen());
  }

  // Check which opening EPDs are in our 3,865-opening ECO book
  const earlyEpds = fens.slice(1, 25).map((f) => fenToEpd(f));
  let bookSet = new Set<string>();
  try {
    const res = await fetch('/api/openings/book-check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ epds: earlyEpds }),
    });
    if (res.ok) {
      const data = await res.json();
      bookSet = new Set<string>(data.bookEpds || []);
    }
  } catch {
    // ignore book lookup error
  }

  const engine = options?.engineOverride ?? getStockfishEngine();
  const evals: PositionEval[] = [];
  const totalPositions = fens.length;

  for (let i = 0; i < totalPositions; i++) {
    if (options?.signal?.aborted) {
      throw new Error('Análisis cancelado');
    }
    const ev = await engine.evaluate(fens[i], depth);
    evals.push(ev);
    options?.onProgress?.(Math.round(((i + 1) / totalPositions) * 100), i, history.length);
  }

  const moves: GameMoveRecord[] = [];
  const userAccuracies: number[] = [];
  let blundersCount = 0;
  let mistakesCount = 0;
  let inaccuraciesCount = 0;
  let stillInBook = true;

  for (let i = 0; i < history.length; i++) {
    const m = history[i];
    const ply = i + 1;
    const moveNumber = Math.ceil(ply / 2);
    const fenBefore = fens[i];
    const fenAfter = fens[i + 1];
    const epdAfter = fenToEpd(fenAfter);
    const uci = `${m.from}${m.to}${m.promotion ?? ''}`;
    const prevMove = i > 0 ? history[i - 1] : null;
    const opponentPrevSan = prevMove ? prevMove.san : null;
    const opponentPrevUci = prevMove
      ? `${prevMove.from}${prevMove.to}${prevMove.promotion ?? ''}`
      : null;

    const beforeEval = evals[i];
    const afterEval = evals[i + 1];

    // Check if still in opening book
    const isBook = stillInBook && ply <= 16 && bookSet.has(epdAfter);
    if (!isBook) stillInBook = false;

    const whiteWinBefore = cpToWinPercent(beforeEval.cp, beforeEval.mate);
    const whiteWinAfter = cpToWinPercent(afterEval.cp, afterEval.mate);

    const moverWinBefore = m.color === 'w' ? whiteWinBefore : 100 - whiteWinBefore;
    const moverWinAfter = m.color === 'w' ? whiteWinAfter : 100 - whiteWinAfter;
    const winPctLoss = Math.max(0, Number((moverWinBefore - moverWinAfter).toFixed(2)));

    const clampedBefore = Math.max(-1000, Math.min(1000, beforeEval.cp));
    const clampedAfter = Math.max(-1000, Math.min(1000, afterEval.cp));
    const moverCpBefore = m.color === 'w' ? clampedBefore : -clampedBefore;
    const moverCpAfter = m.color === 'w' ? clampedAfter : -clampedAfter;
    const cpLoss = Math.max(0, Math.round(moverCpBefore - moverCpAfter));

    const bestMoveUci = beforeEval.bestMove;
    const bestMoveSan = uciToSan(fenBefore, bestMoveUci);
    const isBest = Boolean(bestMoveUci && bestMoveUci === uci);

    const classification = classifyMove({
      isBook,
      isBest,
      winPctLoss,
      cpLoss,
    });

    const phase = detectGamePhase(fenBefore, ply);
    const isUserMove =
      (game.userColor === 'white' && m.color === 'w') ||
      (game.userColor === 'black' && m.color === 'b');

    if (isUserMove) {
      userAccuracies.push(isBook ? 100 : moveAccuracyFromWinLoss(winPctLoss));
      if (classification === 'blunder') blundersCount += 1;
      else if (classification === 'mistake') mistakesCount += 1;
      else if (classification === 'inaccuracy') inaccuraciesCount += 1;
    }

    moves.push({
      gameId: game.id,
      ply,
      moveNumber,
      color: m.color,
      san: m.san,
      uci,
      fenBefore,
      fenAfter,
      epdAfter,
      opponentPrevSan,
      opponentPrevUci,
      evalBefore: beforeEval.cp,
      evalAfter: afterEval.cp,
      mateBefore: beforeEval.mate,
      mateAfter: afterEval.mate,
      bestMoveUci,
      bestMoveSan,
      pvUci: beforeEval.pv,
      cpLoss,
      winPctBefore: Number(moverWinBefore.toFixed(1)),
      winPctAfter: Number(moverWinAfter.toFixed(1)),
      winPctLoss,
      classification,
      phase,
      clockSeconds: clocks[i] ?? null,
      isUserMove,
    });
  }

  const sfAccuracy =
    userAccuracies.length > 0
      ? Number(
          (userAccuracies.reduce((a, b) => a + b, 0) / userAccuracies.length).toFixed(1)
        )
      : 0;

  // Persist to database
  const saveRes = await fetch(`/api/games/${encodeURIComponent(game.id)}/analysis`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sfAccuracy,
      blundersCount,
      mistakesCount,
      inaccuraciesCount,
      moves,
    }),
  });

  if (!saveRes.ok) {
    const errData = await saveRes.json().catch(() => ({}));
    throw new Error(errData.error || 'Error guardando análisis en la base de datos');
  }

  return {
    sfAccuracy,
    blundersCount,
    mistakesCount,
    inaccuraciesCount,
    moves,
  };
}

/**
 * Runs a parallel pool of `concurrency` (default 3) Stockfish 19 WASM Web Workers
 * simultaneously to analyze multiple games 3x–4x faster!
 */
export async function analyzeGamesInParallel(
  games: { id: string; pgn: string; userColor: 'white' | 'black'; opponentUsername?: string }[],
  options?: {
    depth?: number;
    concurrency?: number;
    signal?: AbortSignal;
    onBatchProgress?: (info: {
      completed: number;
      total: number;
      activeOpponents: string[];
      overallPercent: number;
    }) => void;
  }
): Promise<number> {
  if (games.length === 0) return 0;
  const concurrency = Math.max(1, Math.min(4, options?.concurrency ?? 3, games.length));
  const depth = options?.depth ?? 10;

  let nextIdx = 0;
  let completed = 0;
  const perGamePct = new Map<string, number>();
  const activeMap = new Map<number, string>();

  const emitProgress = () => {
    let pctSum = 0;
    for (const g of games) pctSum += perGamePct.get(g.id) ?? 0;
    const overallPercent = Math.round(pctSum / games.length);
    options?.onBatchProgress?.({
      completed,
      total: games.length,
      activeOpponents: Array.from(activeMap.values()),
      overallPercent,
    });
  };

  const workers: StockfishEngine[] = Array.from({ length: concurrency }, () => new StockfishEngine());

  const runWorker = async (workerIdx: number, engine: StockfishEngine) => {
    while (true) {
      if (options?.signal?.aborted) break;
      const idx = nextIdx++;
      if (idx >= games.length) break;
      const g = games[idx];
      activeMap.set(workerIdx, g.opponentUsername || `Game ${idx + 1}`);
      perGamePct.set(g.id, 1);
      emitProgress();

      try {
        await analyzeGameWithStockfish(
          { id: g.id, pgn: g.pgn, userColor: g.userColor },
          {
            depth,
            engineOverride: engine,
            signal: options?.signal,
            onProgress: (pct) => {
              perGamePct.set(g.id, pct);
              emitProgress();
            },
          }
        );
        perGamePct.set(g.id, 100);
        completed += 1;
      } catch (err) {
        if (options?.signal?.aborted) break;
        console.error('Parallel worker game error:', g.id, err);
      } finally {
        activeMap.delete(workerIdx);
        emitProgress();
      }
    }
  };

  try {
    await Promise.all(workers.map((eng, i) => runWorker(i, eng)));
  } finally {
    for (const eng of workers) {
      eng.terminate();
    }
  }

  return completed;
}


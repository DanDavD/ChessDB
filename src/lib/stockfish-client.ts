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

  const engine = getStockfishEngine();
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

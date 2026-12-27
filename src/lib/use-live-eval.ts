'use client';

import { useEffect, useRef, useState } from 'react';
import { getStockfishEngine } from './stockfish-client';

const START_PREFIX = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';

/**
 * Always keeps the EvalBar 100% synced with the exact current board FEN —
 * across moves, undo, reset, game switches, puzzles, and lessons!
 */
export function useLiveEval(fen: string, enabled = true, depth = 9) {
  const [evalState, setEvalState] = useState<{ cp: number; mate: number | null }>({
    cp: 20,
    mate: null,
  });
  const reqIdRef = useRef(0);

  useEffect(() => {
    if (!enabled || !fen) return;

    const myId = ++reqIdRef.current;

    if (fen.startsWith(START_PREFIX)) {
      setEvalState({ cp: 20, mate: null });
      return;
    }

    const timer = setTimeout(() => {
      void getStockfishEngine()
        .evaluate(fen, depth)
        .then((res) => {
          if (myId !== reqIdRef.current) return;
          setEvalState({ cp: res.cp, mate: res.mate });
        })
        .catch(() => {
          // ignore transient eval cancel
        });
    }, 110);

    return () => {
      clearTimeout(timer);
    };
  }, [fen, enabled, depth]);

  return evalState;
}

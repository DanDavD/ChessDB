'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { Chessboard } from 'react-chessboard';
import {
  BookOpen,
  Cpu,
  Database,
  FlipVertical2,
  GraduationCap,
  Loader2,
  RotateCcw,
  Search,
  Undo2,
} from 'lucide-react';
import { EvalBar } from '@/components/EvalBar';
import { fenToEpd, formatEval, uciToSan } from '@/lib/chess-utils';
import { playSoundForMove } from '@/lib/chess-sounds';
import { useLiveEval } from '@/lib/use-live-eval';
import { loadSavedUsername } from '@/lib/coach-storage';
import { getStockfishEngine } from '@/lib/stockfish-client';
import type { OpeningRecord } from '@/lib/types';

const PRESETS = [
  {
    label: "King's Indian Defense (KID)",
    pgn: '1. d4 Nf6 2. c4 g6 3. Nc3 Bg7 4. e4 d6',
    orientation: 'black' as const,
  },
  {
    label: "King's Indian Attack (KIA)",
    pgn: '1. Nf3 d5 2. g3 Nf6 3. Bg2 e6 4. O-O Be7 5. d3 O-O 6. Nbd2',
    orientation: 'white' as const,
  },
  {
    label: 'Pirc Defense',
    pgn: '1. e4 d6 2. d4 Nf6 3. Nc3 g6',
    orientation: 'black' as const,
  },
  {
    label: 'Réti Opening',
    pgn: '1. Nf3 d5 2. g3 c5 3. Bg2 Nc6 4. O-O',
    orientation: 'white' as const,
  },
];

interface PersonalMoveStat {
  san: string;
  uci: string;
  games: number;
  wins: number;
  losses: number;
  draws: number;
  avgCpLoss: number;
  blunders: number;
}

interface NextBookMove {
  uci: string;
  linesCount: number;
  sampleName: string;
  sampleEco: string;
}

export default function OpeningsPage() {
  const [chess] = useState(() => new Chess());
  const [fen, setFen] = useState(chess.fen());
  const [movesSan, setMovesSan] = useState<string[]>([]);
  const [movesUci, setMovesUci] = useState<string[]>([]);
  const [orientation, setOrientation] = useState<'white' | 'black'>('white');
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);

  const [totalCount, setTotalCount] = useState(0);
  const [exactMatch, setExactMatch] = useState<OpeningRecord | null>(null);
  const [continuations, setContinuations] = useState<OpeningRecord[]>([]);
  const [nextBookMoves, setNextBookMoves] = useState<NextBookMove[]>([]);
  const [personalStats, setPersonalStats] = useState<PersonalMoveStat[]>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<OpeningRecord[]>([]);
  const [searching, setSearching] = useState(false);

  const liveEval = useLiveEval(fen, true, 9);
  const [bestMoveSan, setBestMoveSan] = useState<string | null>(null);
  const [evaluating, setEvaluating] = useState(false);

  const syncPositionData = useCallback(async (currentFen: string, currentUcis: string[]) => {
    const epd = fenToEpd(currentFen);
    const username = loadSavedUsername();
    const params = new URLSearchParams({ epd });
    if (currentUcis.length > 0) params.set('uciPrefix', currentUcis.join(' '));
    if (username) params.set('username', username);

    try {
      const res = await fetch(`/api/openings?${params.toString()}`, { cache: 'no-store' });
      const data = await res.json();
      setTotalCount(data.totalCount || 0);
      setExactMatch(data.exactMatch || null);
      setContinuations(data.continuations || []);
      setNextBookMoves(data.nextBookMoves || []);
      setPersonalStats(data.personalStats || []);
    } catch {
      // ignore
    }
  }, []);

  const fetchSearch = useCallback(async (q: string) => {
    setSearching(true);
    try {
      const res = await fetch(`/api/openings?q=${encodeURIComponent(q)}&limit=30`, {
        cache: 'no-store',
      });
      const data = await res.json();
      setTotalCount(data.totalCount || 0);
      setSearchResults(data.openings || []);
    } finally {
      setSearching(false);
    }
  }, []);

  useEffect(() => {
    syncPositionData(fen, movesUci);
  }, [fen, movesUci, syncPositionData]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchSearch(searchQuery);
    }, 200);
    return () => clearTimeout(timer);
  }, [searchQuery, fetchSearch]);

  function refreshFromChess() {
    const hist = chess.history({ verbose: true });
    setFen(chess.fen());
    setMovesSan(hist.map((m) => m.san));
    setMovesUci(hist.map((m) => `${m.from}${m.to}${m.promotion ?? ''}`));
    setBestMoveSan(null);
    setSelectedSquare(null);
  }

  function makeMove(from: string, to: string): boolean {
    try {
      const m = chess.move({ from, to, promotion: 'q' });
      if (!m) return false;
      playSoundForMove(m);
      refreshFromChess();
      return true;
    } catch {
      return false;
    }
  }

  function makeSanMove(san: string) {
    try {
      const m = chess.move(san);
      if (m) {
        playSoundForMove(m);
        refreshFromChess();
      }
    } catch {
      // ignore
    }
  }

  function loadPgnLine(pgn: string, boardOrient?: 'white' | 'black') {
    try {
      chess.reset();
      chess.loadPgn(pgn);
      if (boardOrient) setOrientation(boardOrient);
      refreshFromChess();
    } catch {
      // ignore
    }
  }

  async function evaluateCurrentPosition() {
    setEvaluating(true);
    try {
      const ev = await getStockfishEngine().evaluate(fen, 13);
      setBestMoveSan(uciToSan(fen, ev.bestMove));
    } finally {
      setEvaluating(false);
    }
  }

  const squareStyles = useMemo(() => {
    if (!selectedSquare) return {};
    return { [selectedSquare]: { backgroundColor: 'rgba(129, 182, 76, 0.55)' } };
  }, [selectedSquare]);

  return (
    <div className="space-y-4">
      {/* Header + Quick Presets */}
      <div className="flex flex-col gap-3 rounded-lg bg-[#262522] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-black text-white">
            <GraduationCap className="h-5 w-5 text-[#3aa6ff]" />
            Opening Explorer &amp; ECO Database
          </h1>
          <p className="text-xs text-[#9d9b98]">
            {totalCount.toLocaleString()} official ECO lines · Compare book moves with your real Chess.com stats
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => loadPgnLine(p.pgn, p.orientation)}
              className="btn-chess-dark rounded px-2.5 py-1.5 text-xs"
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* LEFT: Board + EvalBar (6/12) */}
        <div className="space-y-2.5 lg:col-span-6">
          <div className="flex items-stretch gap-2">
            <div className="h-[360px] sm:h-[490px]">
              <EvalBar cp={liveEval.cp} mate={liveEval.mate} orientation={orientation} />
            </div>
            <div className="flex-1 max-w-[490px] overflow-hidden rounded-[4px] shadow-2xl">
              <Chessboard
                options={{
                  id: 'chesscom-openings-board',
                  position: fen,
                  boardOrientation: orientation,
                  allowDragging: true,
                  squareStyles,
                  darkSquareStyle: { backgroundColor: '#779556' },
                  lightSquareStyle: { backgroundColor: '#ebecd0' },
                  onPieceDrop: ({ sourceSquare, targetSquare }) => {
                    if (!targetSquare) return false;
                    return makeMove(sourceSquare, targetSquare);
                  },
                  onSquareClick: ({ square }) => {
                    if (!selectedSquare) setSelectedSquare(square);
                    else if (selectedSquare === square) setSelectedSquare(null);
                    else if (!makeMove(selectedSquare, square)) setSelectedSquare(square);
                  },
                }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-lg bg-[#262522] p-2.5">
            <button
              type="button"
              onClick={() => {
                chess.undo();
                refreshFromChess();
              }}
              className="btn-chess-dark flex items-center gap-1 rounded px-3 py-1.5 text-xs"
            >
              <Undo2 className="h-3.5 w-3.5" /> Undo
            </button>
            <button
              type="button"
              onClick={() => {
                chess.reset();
                refreshFromChess();
              }}
              className="btn-chess-dark flex items-center gap-1 rounded px-3 py-1.5 text-xs"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </button>
            <button
              type="button"
              onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
              className="btn-chess-dark flex items-center gap-1 rounded px-3 py-1.5 text-xs"
            >
              <FlipVertical2 className="h-3.5 w-3.5" /> Flip
            </button>
            <button
              type="button"
              disabled={evaluating}
              onClick={evaluateCurrentPosition}
              className="btn-chess-green ml-auto flex items-center gap-1.5 rounded px-3.5 py-1.5 text-xs"
            >
              {evaluating ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Evaluating...
                </>
              ) : (
                <>
                  <Cpu className="h-3.5 w-3.5" /> Stockfish 19
                </>
              )}
            </button>
          </div>

          <div className="rounded-lg bg-[#262522] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-bold text-white">
                {exactMatch ? `${exactMatch.eco} · ${exactMatch.name}` : 'Custom Position'}
              </span>
              {bestMoveSan && (
                <span className="rounded bg-[#81b64c]/20 px-2 py-0.5 font-mono text-xs font-bold text-[#95c95e]">
                  SF: {bestMoveSan} ({formatEval(liveEval.cp, liveEval.mate)})
                </span>
              )}
            </div>
            <div className="mt-1 font-mono text-xs text-[#9d9b98]">
              {movesSan.length > 0
                ? movesSan
                    .map((s, i) => (i % 2 === 0 ? `${Math.floor(i / 2) + 1}. ${s}` : s))
                    .join(' ')
                : 'Starting position — move a piece or pick a KID / KIA preset.'}
            </div>
          </div>
        </div>

        {/* RIGHT: Personal Stats + Local ECO Book Tree + ECO Search (6/12) */}
        <div className="space-y-4 lg:col-span-6">
          {/* Your Real Games From This Position */}
          <div className="rounded-lg bg-[#262522] p-4">
            <h2 className="mb-2.5 flex items-center gap-2 text-sm font-bold text-white">
              <Database className="h-4 w-4 text-[#81b64c]" />
              Your Chess.com Stats From This Position
            </h2>
            {personalStats.length > 0 ? (
              <div className="space-y-1.5">
                {personalStats.map((st) => {
                  const wr = Math.round((st.wins / st.games) * 100);
                  return (
                    <button
                      key={st.uci}
                      type="button"
                      onClick={() => makeSanMove(st.san)}
                      className="flex w-full items-center justify-between rounded-md bg-[#312f2c] px-3 py-2 text-xs transition hover:bg-[#3b3935]"
                    >
                      <div className="flex items-center gap-3">
                        <span className="w-12 text-left font-mono text-sm font-black text-[#81b64c]">
                          {st.san}
                        </span>
                        <span className="text-[#d6d5d1]">{st.games} games</span>
                        <span className="text-[#9d9b98]">
                          ({st.wins}W / {st.draws}D / {st.losses}L)
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-[#b3b1ad]">{st.avgCpLoss} cp/loss</span>
                        <span className="w-9 text-right font-black text-white">{wr}%</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-[#9d9b98]">
                No analyzed games reached this exact FEN yet. Analyze more games on Overview to see your personal move tree here.
              </p>
            )}
          </div>

          {/* Local ECO Opening Book Tree */}
          <div className="rounded-lg bg-[#262522] p-4">
            <div className="mb-2.5 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-bold text-white">
                <BookOpen className="h-4 w-4 text-[#3aa6ff]" />
                ECO Theory Book Moves
              </h2>
              <span className="text-[11px] font-semibold text-[#9d9b98]">
                {totalCount.toLocaleString()} lines local
              </span>
            </div>

            {nextBookMoves.length > 0 ? (
              <div className="space-y-1.5">
                {nextBookMoves.map((m) => {
                  const san = uciToSan(fen, m.uci) || m.uci;
                  const maxLines = nextBookMoves[0]?.linesCount || 1;
                  const barPct = Math.max(12, Math.round((m.linesCount / maxLines) * 100));
                  return (
                    <button
                      key={m.uci}
                      type="button"
                      onClick={() => makeMove(m.uci.slice(0, 2), m.uci.slice(2, 4))}
                      className="flex w-full items-center gap-3 rounded-md bg-[#312f2c] px-3 py-2 text-xs transition hover:bg-[#3b3935]"
                    >
                      <span className="w-12 text-left font-mono text-sm font-black text-white">
                        {san}
                      </span>
                      <div className="flex-1 text-left">
                        <div className="truncate font-semibold text-[#d6d5d1]">{m.sampleName}</div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#1e1d1a]">
                          <div
                            className="h-full rounded-full bg-[#81b64c]"
                            style={{ width: `${barPct}%` }}
                          />
                        </div>
                      </div>
                      <span className="shrink-0 rounded bg-[#262522] px-2 py-0.5 font-mono text-[10px] font-bold text-[#9d9b98]">
                        {m.linesCount} lines
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-[#9d9b98]">
                Out of main ECO book. Click <strong>Stockfish 19</strong> to evaluate this position.
              </p>
            )}
          </div>

          {/* Searchable ECO Catalog */}
          <div className="rounded-lg bg-[#262522] p-4">
            <div className="mb-2.5 flex items-center justify-between">
              <h2 className="text-sm font-bold text-white">
                ECO Catalog ({totalCount.toLocaleString()})
              </h2>
              {continuations.length > 0 && !searchQuery && (
                <span className="text-[11px] text-[#9d9b98]">
                  {continuations.length} continuations
                </span>
              )}
            </div>

            <div className="relative mb-3">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#8b8987]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search ECO (King's Indian, Pirc, E60, A07...)"
                className="w-full rounded-md border border-[#3d3b37] bg-[#1e1d1a] pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-[#73716e] focus:border-[#81b64c] focus:outline-none"
              />
            </div>

            <div className="max-h-56 space-y-1 overflow-y-auto pr-1">
              {searching ? (
                <div className="py-4 text-center text-xs text-[#9d9b98]">Searching...</div>
              ) : (searchQuery
                  ? searchResults
                  : continuations.length > 0
                    ? continuations
                    : searchResults
                ).map((op) => (
                  <button
                    key={op.id}
                    type="button"
                    onClick={() => loadPgnLine(op.pgn)}
                    className="flex w-full flex-col rounded-md bg-[#312f2c] px-3 py-2 text-left transition hover:bg-[#3b3935]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white">{op.name}</span>
                      <span className="rounded bg-[#262522] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#81b64c]">
                        {op.eco}
                      </span>
                    </div>
                    <span className="mt-0.5 truncate font-mono text-[11px] text-[#9d9b98]">
                      {op.pgn}
                    </span>
                  </button>
                ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

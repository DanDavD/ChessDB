'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { Chessboard } from 'react-chessboard';
import {
  BookOpen,
  Cpu,
  Database,
  FlipVertical2,
  Globe,
  Loader2,
  RotateCcw,
  Search,
  Undo2,
} from 'lucide-react';
import { EvalBar } from '@/components/EvalBar';
import { fenToEpd, formatEval, uciToSan } from '@/lib/chess-utils';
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

  // Search box
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<OpeningRecord[]>([]);
  const [searching, setSearching] = useState(false);

  // Stockfish live eval
  const [evalCp, setEvalCp] = useState(20);
  const [evalMate, setEvalMate] = useState<number | null>(null);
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
    }, 220);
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
      refreshFromChess();
      return true;
    } catch {
      return false;
    }
  }

  function makeSanMove(san: string) {
    try {
      const m = chess.move(san);
      if (m) refreshFromChess();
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
      setEvalCp(ev.cp);
      setEvalMate(ev.mate);
      setBestMoveSan(uciToSan(fen, ev.bestMove));
    } finally {
      setEvaluating(false);
    }
  }

  const squareStyles = useMemo(() => {
    if (!selectedSquare) return {};
    return { [selectedSquare]: { backgroundColor: 'rgba(16, 185, 129, 0.45)' } };
  }, [selectedSquare]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-white">
            <BookOpen className="h-5 w-5 text-emerald-400" />
            Base de Datos de Aperturas ECO & Repertorio
          </h1>
          <p className="text-xs text-slate-400">
            Explora {totalCount.toLocaleString()} líneas ECO oficiales, compara con tus propias estadísticas de Chess.com y la base de Maestros/Lichess.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => loadPgnLine(p.pgn, p.orientation)}
              className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Interactive Board + Controls */}
        <div className="space-y-3 lg:col-span-6">
          <div className="flex items-stretch gap-2.5">
            <div className="h-[360px] sm:h-[460px]">
              <EvalBar cp={evalCp} mate={evalMate} orientation={orientation} />
            </div>
            <div className="flex-1 max-w-[460px] overflow-hidden rounded-xl border border-slate-700/80 shadow-2xl">
              <Chessboard
                options={{
                  id: 'openings-explorer-board',
                  position: fen,
                  boardOrientation: orientation,
                  allowDragging: true,
                  squareStyles,
                  darkSquareStyle: { backgroundColor: '#739552' },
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

          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-[#141922] p-2.5">
            <button
              type="button"
              onClick={() => {
                chess.undo();
                refreshFromChess();
              }}
              className="flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-700"
            >
              <Undo2 className="h-3.5 w-3.5" /> Deshacer
            </button>
            <button
              type="button"
              onClick={() => {
                chess.reset();
                refreshFromChess();
              }}
              className="flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-700"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reiniciar
            </button>
            <button
              type="button"
              onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
              className="flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-700"
            >
              <FlipVertical2 className="h-3.5 w-3.5" /> Girar
            </button>
            <button
              type="button"
              disabled={evaluating}
              onClick={evaluateCurrentPosition}
              className="ml-auto flex items-center gap-1.5 rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
            >
              {evaluating ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Evaluando...
                </>
              ) : (
                <>
                  <Cpu className="h-3.5 w-3.5" /> Stockfish 19
                </>
              )}
            </button>
          </div>

          {/* Current Opening & PGN Bar */}
          <div className="rounded-xl border border-slate-800 bg-[#141922] p-3.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-white">
                {exactMatch ? `${exactMatch.eco} · ${exactMatch.name}` : 'Posición personalizada'}
              </span>
              {bestMoveSan && (
                <span className="rounded bg-sky-500/15 px-2 py-0.5 font-mono text-xs text-sky-300">
                  SF: {bestMoveSan} ({formatEval(evalCp, evalMate)})
                </span>
              )}
            </div>
            <div className="font-mono text-xs text-slate-400">
              {movesSan.length > 0
                ? movesSan
                    .map((s, i) => (i % 2 === 0 ? `${Math.floor(i / 2) + 1}. ${s}` : s))
                    .join(' ')
                : 'Posición inicial — mueve una pieza o selecciona un preset KID / KIA.'}
            </div>
          </div>
        </div>

        {/* Right: Personal Stats + Lichess Explorer + ECO Search */}
        <div className="space-y-4 lg:col-span-6">
          {/* Your Personal Stats from this EXACT position */}
          <div className="rounded-xl border border-slate-800 bg-[#141922] p-4">
            <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-white">
              <Database className="h-4 w-4 text-emerald-400" />
              Tus partidas reales desde esta posición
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
                      className="flex w-full items-center justify-between rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2 text-xs hover:border-emerald-500/40"
                    >
                      <div className="flex items-center gap-3">
                        <span className="w-12 text-left font-mono text-sm font-bold text-emerald-300">
                          {st.san}
                        </span>
                        <span className="text-slate-400">{st.games} partidas</span>
                        <span className="text-slate-400">
                          ({st.wins}W / {st.draws}D / {st.losses}L)
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-slate-300">{st.avgCpLoss} cp/loss</span>
                        <span className="w-9 text-right font-semibold text-white">{wr}%</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Aún no tienes partidas analizadas registradas en esta posición exacta (o analiza más partidas con Stockfish en el Dashboard).
              </p>
            )}
          </div>

          {/* Local ECO Opening Book Tree */}
          <div className="rounded-xl border border-slate-800 bg-[#141922] p-4">
            <div className="mb-2.5 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                <Globe className="h-4 w-4 text-sky-400" />
                Árbol de Teoría ECO (Jugadas de Libro)
              </h2>
              <span className="text-[11px] text-slate-400">
                100% local · {totalCount.toLocaleString()} líneas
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
                      className="flex w-full items-center gap-3 rounded-lg border border-slate-800 bg-slate-900/50 px-3 py-2 text-xs hover:border-sky-500/40"
                    >
                      <span className="w-12 text-left font-mono text-sm font-bold text-sky-300">
                        {san}
                      </span>
                      <div className="flex-1 text-left">
                        <div className="truncate text-slate-200">{m.sampleName}</div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                          <div
                            className="h-full rounded-full bg-sky-500/80"
                            style={{ width: `${barPct}%` }}
                          />
                        </div>
                      </div>
                      <span className="shrink-0 rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                        {m.linesCount} {m.linesCount === 1 ? 'línea' : 'líneas'}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Ya saliste del libro ECO principal. Usa el botón <strong>Stockfish 19</strong> para evaluar la posición.
              </p>
            )}
          </div>

          {/* Searchable ECO Database */}
          <div className="rounded-xl border border-slate-800 bg-[#141922] p-4">
            <div className="mb-2.5 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">
                Catálogo ECO Local ({totalCount.toLocaleString()} aperturas)
              </h2>
              {continuations.length > 0 && !searchQuery && (
                <span className="text-[11px] text-slate-400">
                  {continuations.length} variantes siguientes
                </span>
              )}
            </div>

            <div className="relative mb-3">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar apertura (ej: King's Indian, Pirc, E60, A07)..."
                className="w-full rounded-lg border border-slate-700 bg-slate-900 pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div className="max-h-56 space-y-1 overflow-y-auto pr-1">
              {searching ? (
                <div className="py-4 text-center text-xs text-slate-500">Buscando...</div>
              ) : (searchQuery ? searchResults : continuations.length > 0 ? continuations : searchResults).map(
                (op) => (
                  <button
                    key={op.id}
                    type="button"
                    onClick={() => loadPgnLine(op.pgn)}
                    className="flex w-full flex-col rounded-lg border border-slate-800/80 bg-slate-900/50 px-3 py-2 text-left hover:border-emerald-500/40"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-100">{op.name}</span>
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                        {op.eco}
                      </span>
                    </div>
                    <span className="mt-0.5 truncate font-mono text-[11px] text-slate-400">
                      {op.pgn}
                    </span>
                  </button>
                )
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

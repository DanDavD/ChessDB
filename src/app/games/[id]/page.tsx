'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { Chess } from 'chess.js';
import { Chessboard } from 'react-chessboard';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Cpu,
  ExternalLink,
  FlipVertical2,
  Loader2,
  RotateCcw,
  Swords,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EvalBar } from '@/components/EvalBar';
import { CoachPanel } from '@/components/CoachPanel';
import { analyzeGameWithStockfish, getStockfishEngine } from '@/lib/stockfish-client';
import { formatEval, pvUciToSan } from '@/lib/chess-utils';
import type { GameMoveRecord, GameRecord, MoveClassification } from '@/lib/types';

const CLASS_BADGE: Record<
  MoveClassification,
  { symbol: string; label: string; color: string; bg: string }
> = {
  book: { symbol: '📖', label: 'Libro', color: 'text-amber-300', bg: 'bg-amber-500/15' },
  best: { symbol: '★', label: 'Mejor', color: 'text-emerald-300', bg: 'bg-emerald-500/15' },
  excellent: { symbol: '!', label: 'Excelente', color: 'text-teal-300', bg: 'bg-teal-500/15' },
  good: { symbol: '✓', label: 'Buena', color: 'text-sky-300', bg: 'bg-sky-500/15' },
  inaccuracy: { symbol: '?!', label: 'Imprecisión', color: 'text-yellow-300', bg: 'bg-yellow-500/15' },
  mistake: { symbol: '?', label: 'Error', color: 'text-orange-300', bg: 'bg-orange-500/15' },
  blunder: { symbol: '??', label: 'Blunder', color: 'text-rose-300', bg: 'bg-rose-500/20' },
};

interface ParsedPly {
  ply: number;
  moveNumber: number;
  color: 'w' | 'b';
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
}

export default function GameReviewPage() {
  const params = useParams<{ id: string }>();
  const gameId = decodeURIComponent(params.id);

  const [game, setGame] = useState<GameRecord | null>(null);
  const [analyzedMoves, setAnalyzedMoves] = useState<GameMoveRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Navigation state: plyIndex = 0 is initial board, 1..N is after ply N
  const [plyIndex, setPlyIndex] = useState(0);
  const [orientation, setOrientation] = useState<'white' | 'black'>('white');

  // Stockfish analysis runner
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzePct, setAnalyzePct] = useState(0);
  const [depth, setDepth] = useState(12);

  // Practice / Replay vs Stockfish mode
  const [practiceMode, setPracticeMode] = useState(false);
  const [practiceFen, setPracticeFen] = useState('');
  const [practiceStartFen, setPracticeStartFen] = useState('');
  const [practiceHistory, setPracticeHistory] = useState<string[]>([]);
  const [practiceThinking, setPracticeThinking] = useState(false);
  const [practiceEval, setPracticeEval] = useState<{ cp: number; mate: number | null }>({
    cp: 0,
    mate: null,
  });
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);

  const loadGame = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/games/${encodeURIComponent(gameId)}`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'No se pudo cargar la partida');
      } else {
        setGame(data.game);
        setAnalyzedMoves(data.moves || []);
        setOrientation(data.game.userColor || 'white');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error de red');
    } finally {
      setLoading(false);
    }
  }, [gameId]);

  useEffect(() => {
    loadGame();
  }, [loadGame]);

  // Parse raw PGN plies so board works even before Stockfish analysis
  const parsedPlies = useMemo<ParsedPly[]>(() => {
    if (!game?.pgn) return [];
    try {
      const chess = new Chess();
      chess.loadPgn(game.pgn);
      const history = chess.history({ verbose: true });
      const replay = new Chess();
      return history.map((m, idx) => {
        const fenBefore = replay.fen();
        replay.move(m);
        const fenAfter = replay.fen();
        return {
          ply: idx + 1,
          moveNumber: Math.ceil((idx + 1) / 2),
          color: m.color,
          san: m.san,
          uci: `${m.from}${m.to}${m.promotion ?? ''}`,
          fenBefore,
          fenAfter,
        };
      });
    } catch {
      return [];
    }
  }, [game?.pgn]);

  const totalPlies = parsedPlies.length;

  // Keyboard navigation
  useEffect(() => {
    if (practiceMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowLeft') setPlyIndex((p) => Math.max(0, p - 1));
      else if (e.key === 'ArrowRight') setPlyIndex((p) => Math.min(totalPlies, p + 1));
      else if (e.key === 'ArrowUp') setPlyIndex(0);
      else if (e.key === 'ArrowDown') setPlyIndex(totalPlies);
      else if (e.key.toLowerCase() === 'f') {
        setOrientation((o) => (o === 'white' ? 'black' : 'white'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [totalPlies, practiceMode]);

  const currentPly = plyIndex > 0 ? parsedPlies[plyIndex - 1] : null;
  const currentAnalysis = plyIndex > 0 ? analyzedMoves[plyIndex - 1] || null : null;

  const displayedFen = practiceMode
    ? practiceFen
    : currentPly
      ? currentPly.fenAfter
      : 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  const displayedEvalCp = practiceMode
    ? practiceEval.cp
    : currentAnalysis
      ? currentAnalysis.evalAfter
      : 0;
  const displayedEvalMate = practiceMode
    ? practiceEval.mate
    : currentAnalysis
      ? currentAnalysis.mateAfter
      : null;

  // Board arrows: show Stockfish best move & played move
  const arrows = useMemo(() => {
    if (practiceMode || !currentAnalysis) return [];
    const list: { startSquare: string; endSquare: string; color: string }[] = [];
    // If move was mistake/blunder/inaccuracy, show what Stockfish recommended from fenBefore!
    // Wait: displayedFen is fenAfter, so if we want to inspect the recommendation clearly,
    // when looking at a blunder we show the played move in red and if user steps back 1 ply, or show next best move!
    // Even better: when viewing ply K, show the best reply from fenAfter in subtle blue, OR if viewing K-1 before a blunder show best move in emerald!
    const nextAnalysis = analyzedMoves[plyIndex];
    if (nextAnalysis && nextAnalysis.isUserMove && nextAnalysis.bestMoveUci) {
      const b = nextAnalysis.bestMoveUci;
      if (b.length >= 4) {
        list.push({
          startSquare: b.slice(0, 2),
          endSquare: b.slice(2, 4),
          color: 'rgba(16, 185, 129, 0.85)',
        });
      }
    }
    if (currentAnalysis.uci && currentAnalysis.uci.length >= 4) {
      const isBad =
        currentAnalysis.classification === 'blunder' ||
        currentAnalysis.classification === 'mistake';
      if (isBad) {
        list.push({
          startSquare: currentAnalysis.uci.slice(0, 2),
          endSquare: currentAnalysis.uci.slice(2, 4),
          color:
            currentAnalysis.classification === 'blunder'
              ? 'rgba(244, 63, 94, 0.85)'
              : 'rgba(245, 158, 11, 0.85)',
        });
      }
    }
    return list;
  }, [practiceMode, currentAnalysis, analyzedMoves, plyIndex]);

  const squareStyles = useMemo(() => {
    const styles: Record<string, React.CSSProperties> = {};
    if (!practiceMode && currentPly && currentPly.uci.length >= 4) {
      styles[currentPly.uci.slice(0, 2)] = { backgroundColor: 'rgba(250, 204, 21, 0.28)' };
      styles[currentPly.uci.slice(2, 4)] = { backgroundColor: 'rgba(250, 204, 21, 0.42)' };
    }
    if (practiceMode && selectedSquare) {
      styles[selectedSquare] = { backgroundColor: 'rgba(16, 185, 129, 0.45)' };
    }
    return styles;
  }, [practiceMode, currentPly, selectedSquare]);

  // Eval chart data
  const evalChartData = useMemo(() => {
    return analyzedMoves.map((m) => ({
      ply: m.ply,
      label: `${m.moveNumber}${m.color === 'w' ? '.' : '...'} ${m.san}`,
      eval: Math.max(-8, Math.min(8, Number((m.evalAfter / 100).toFixed(2)))),
      classification: m.classification,
    }));
  }, [analyzedMoves]);

  async function handleRunAnalysis() {
    if (!game || analyzing) return;
    setAnalyzing(true);
    setAnalyzePct(0);
    setError('');
    try {
      await analyzeGameWithStockfish(
        { id: game.id, pgn: game.pgn, userColor: game.userColor },
        {
          depth,
          onProgress: (pct) => setAnalyzePct(pct),
        }
      );
      await loadGame();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error analizando partida');
    } finally {
      setAnalyzing(false);
    }
  }

  function jumpToNextBlunder() {
    if (analyzedMoves.length === 0) return;
    const next = analyzedMoves.find(
      (m) =>
        m.ply > plyIndex &&
        m.isUserMove &&
        (m.classification === 'blunder' || m.classification === 'mistake')
    );
    if (next) {
      setPlyIndex(next.ply);
    } else {
      const first = analyzedMoves.find(
        (m) =>
          m.isUserMove && (m.classification === 'blunder' || m.classification === 'mistake')
      );
      if (first) setPlyIndex(first.ply);
    }
  }

  function startPracticeFromHere(beforeCurrentMove = false) {
    // By default, if standing on a blunder/mistake of yours, start BEFORE your mistake so you can replay it!
    const targetFen =
      beforeCurrentMove && currentPly
        ? currentPly.fenBefore
        : currentPly
          ? currentPly.fenAfter
          : 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    setPracticeStartFen(targetFen);
    setPracticeFen(targetFen);
    setPracticeHistory([]);
    setPracticeEval({
      cp: beforeCurrentMove && currentAnalysis ? currentAnalysis.evalBefore : displayedEvalCp,
      mate: beforeCurrentMove && currentAnalysis ? currentAnalysis.mateBefore : displayedEvalMate,
    });
    setPracticeMode(true);
    setSelectedSquare(null);
  }

  async function applyPracticeMove(from: string, to: string): Promise<boolean> {
    if (!practiceMode || practiceThinking) return false;
    try {
      const chess = new Chess(practiceFen);
      const move = chess.move({ from, to, promotion: 'q' });
      if (!move) return false;

      const afterUserFen = chess.fen();
      setPracticeFen(afterUserFen);
      setPracticeHistory((prev) => [...prev, move.san]);
      setSelectedSquare(null);

      if (chess.isGameOver()) return true;

      // Stockfish responds
      setPracticeThinking(true);
      const engine = getStockfishEngine();
      const ev = await engine.evaluate(afterUserFen, 11);
      setPracticeEval({ cp: ev.cp, mate: ev.mate });

      if (ev.bestMove && ev.bestMove.length >= 4) {
        const replyChess = new Chess(afterUserFen);
        const reply = replyChess.move({
          from: ev.bestMove.slice(0, 2),
          to: ev.bestMove.slice(2, 4),
          promotion: ev.bestMove.length > 4 ? ev.bestMove[4] : 'q',
        });
        if (reply) {
          setPracticeFen(replyChess.fen());
          setPracticeHistory((prev) => [...prev, reply.san]);
        }
      }
      return true;
    } catch {
      return false;
    } finally {
      setPracticeThinking(false);
    }
  }

  // Coach context focuses on the selected move (or the upcoming user mistake if standing right before it)
  const coachTargetMove = useMemo(() => {
    if (currentAnalysis) return currentAnalysis;
    return analyzedMoves[plyIndex] || null;
  }, [currentAnalysis, analyzedMoves, plyIndex]);

  const coachContext = useMemo(() => {
    if (!game) return {};
    const m = coachTargetMove;
    return {
      openingName: game.openingName,
      structureTag: game.structureTag,
      userColor: game.userColor,
      moveNumber: m?.moveNumber ?? currentPly?.moveNumber ?? 1,
      phase: m?.phase ?? 'opening',
      fen: m?.fenBefore ?? displayedFen,
      opponentPrevSan: m?.opponentPrevSan ?? null,
      playedSan: m?.san ?? currentPly?.san ?? null,
      classification: m?.classification ?? 'unclassified',
      cpLoss: m?.cpLoss ?? 0,
      bestMoveSan: m?.bestMoveSan ?? null,
      pvSan: m?.fenBefore && m?.pvUci ? pvUciToSan(m.fenBefore, m.pvUci, 6) : [],
      evalBeforeFormatted: m ? formatEval(m.evalBefore, m.mateBefore) : '0.0',
      evalAfterFormatted: m ? formatEval(m.evalAfter, m.mateAfter) : '0.0',
    };
  }, [game, coachTargetMove, currentPly, displayedFen]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24 text-sm text-slate-400">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-400" /> Cargando partida...
      </div>
    );
  }

  if (error || !game) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-200">
        {error || 'Partida no encontrada.'}{' '}
        <Link href="/games" className="underline">
          Volver a partidas
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-[#141922] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            href="/games"
            className="mb-1 inline-flex items-center gap-1 text-xs text-slate-400 hover:text-emerald-300"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Volver a partidas
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-base font-bold text-white sm:text-lg">
              {game.userColor === 'white'
                ? `${game.username} (${game.userRating}) vs ${game.opponentUsername} (${game.opponentRating})`
                : `${game.opponentUsername} (${game.opponentRating}) vs ${game.username} (${game.userRating})`}
            </h1>
            <span
              className={`rounded-md px-2 py-0.5 text-xs font-bold ${
                game.result === 'win'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : game.result === 'loss'
                    ? 'bg-rose-500/20 text-rose-300'
                    : 'bg-slate-700 text-slate-300'
              }`}
            >
              {game.result === 'win' ? 'Victoria' : game.result === 'loss' ? 'Derrota' : 'Tablas'} ·{' '}
              {game.termination}
            </span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-medium text-emerald-300">
              {game.structureTag}
            </span>
            <span className="text-slate-300">
              {game.eco ? `${game.eco} · ` : ''}
              {game.openingName}
            </span>
            {game.sfAccuracy !== null && (
              <span className="text-sky-300 font-semibold">
                Precisión SF: {game.sfAccuracy}% ({game.blundersCount}?? · {game.mistakesCount}?)
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={depth}
            onChange={(e) => setDepth(Number(e.target.value))}
            disabled={analyzing}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-slate-200"
          >
            <option value={10}>Depth 10</option>
            <option value={12}>Depth 12</option>
            <option value={14}>Depth 14</option>
          </select>

          <button
            type="button"
            disabled={analyzing}
            onClick={handleRunAnalysis}
            className="flex items-center gap-1.5 rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
          >
            {analyzing ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> {analyzePct}%
              </>
            ) : (
              <>
                <Cpu className="h-3.5 w-3.5" />{' '}
                {game.analyzedAt ? 'Re-analizar Stockfish' : 'Analizar con Stockfish'}
              </>
            )}
          </button>

          <a
            href={game.url}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
          >
            Chess.com <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>

      {/* Main 2-column Layout */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Board + EvalBar + Controls + Eval Chart */}
        <div className="space-y-3 lg:col-span-7">
          {practiceMode && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
              <div className="flex items-center gap-2">
                <Swords className="h-4 w-4 text-emerald-400" />
                <span>
                  <strong>Modo Práctica contra Stockfish 19</strong>{' '}
                  {practiceThinking ? '· Stockfish pensando...' : '· Mueve una pieza en el tablero'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPracticeFen(practiceStartFen);
                    setPracticeHistory([]);
                  }}
                  className="inline-flex items-center gap-1 rounded bg-slate-800 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-700"
                >
                  <RotateCcw className="h-3 w-3" /> Reiniciar
                </button>
                <button
                  type="button"
                  onClick={() => setPracticeMode(false)}
                  className="rounded bg-emerald-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-emerald-400"
                >
                  Salir de práctica
                </button>
              </div>
            </div>
          )}

          <div className="flex items-stretch gap-2.5">
            <div className="h-[360px] sm:h-[480px] lg:h-[520px]">
              <EvalBar
                cp={displayedEvalCp}
                mate={displayedEvalMate}
                orientation={orientation}
              />
            </div>

            <div className="flex-1 max-w-[520px] overflow-hidden rounded-xl border border-slate-700/80 shadow-2xl">
              <Chessboard
                options={{
                  id: 'game-review-board',
                  position: displayedFen,
                  boardOrientation: orientation,
                  allowDragging: practiceMode && !practiceThinking,
                  arrows,
                  squareStyles,
                  darkSquareStyle: { backgroundColor: '#739552' },
                  lightSquareStyle: { backgroundColor: '#ebecd0' },
                  onPieceDrop: ({ sourceSquare, targetSquare }) => {
                    if (!practiceMode || !targetSquare) return false;
                    void applyPracticeMove(sourceSquare, targetSquare);
                    return true;
                  },
                  onSquareClick: ({ square }) => {
                    if (!practiceMode || practiceThinking) return;
                    if (!selectedSquare) {
                      setSelectedSquare(square);
                    } else if (selectedSquare === square) {
                      setSelectedSquare(null);
                    } else {
                      void applyPracticeMove(selectedSquare, square).then((ok) => {
                        if (!ok) setSelectedSquare(square);
                      });
                    }
                  },
                }}
              />
            </div>
          </div>

          {/* Transport & Practice Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#141922] px-3 py-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={practiceMode}
                onClick={() => setPlyIndex(0)}
                className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 disabled:opacity-30"
                title="Inicio"
              >
                <ChevronFirst className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={practiceMode || plyIndex === 0}
                onClick={() => setPlyIndex((p) => Math.max(0, p - 1))}
                className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 disabled:opacity-30"
                title="Anterior (←)"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="px-2 font-mono text-xs text-slate-400">
                {plyIndex} / {totalPlies}
              </span>
              <button
                type="button"
                disabled={practiceMode || plyIndex >= totalPlies}
                onClick={() => setPlyIndex((p) => Math.min(totalPlies, p + 1))}
                className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 disabled:opacity-30"
                title="Siguiente (→)"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={practiceMode}
                onClick={() => setPlyIndex(totalPlies)}
                className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 disabled:opacity-30"
                title="Final"
              >
                <ChevronLast className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
                className="ml-1 rounded-lg p-1.5 text-slate-300 hover:bg-slate-800"
                title="Girar tablero (F)"
              >
                <FlipVertical2 className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {analyzedMoves.length > 0 && !practiceMode && (
                <button
                  type="button"
                  onClick={jumpToNextBlunder}
                  className="flex items-center gap-1 rounded-lg bg-rose-500/15 px-2.5 py-1.5 text-xs font-medium text-rose-300 ring-1 ring-rose-500/30 hover:bg-rose-500/25"
                >
                  <AlertTriangle className="h-3.5 w-3.5" /> Siguiente Error
                </button>
              )}

              {!practiceMode && (
                <button
                  type="button"
                  onClick={() =>
                    startPracticeFromHere(
                      Boolean(
                        currentAnalysis &&
                          currentAnalysis.isUserMove &&
                          (currentAnalysis.classification === 'blunder' ||
                            currentAnalysis.classification === 'mistake')
                      )
                    )
                  }
                  className="flex items-center gap-1.5 rounded-lg bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/40 hover:bg-emerald-500/30"
                >
                  <Swords className="h-3.5 w-3.5" /> Repetir esta posición vs Stockfish
                </button>
              )}
            </div>
          </div>

          {/* Eval Graph */}
          {evalChartData.length > 0 && (
            <div className="rounded-xl border border-slate-800 bg-[#141922] p-3">
              <div className="mb-1 flex items-center justify-between text-[11px] text-slate-400">
                <span>Ventaja a lo largo de la partida (haz clic para saltar a una jugada)</span>
                <span>Blancas arriba · Negras abajo</span>
              </div>
              <div className="h-28 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={evalChartData}
                    onClick={(state) => {
                      const idx = state?.activeTooltipIndex;
                      if (typeof idx === 'number' && evalChartData[idx]) {
                        setPracticeMode(false);
                        setPlyIndex(evalChartData[idx].ply);
                      }
                    }}
                  >
                    <XAxis dataKey="ply" hide />
                    <YAxis domain={[-8, 8]} hide />
                    <ReferenceLine y={0} stroke="#475569" strokeDasharray="3 3" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#334155',
                        borderRadius: '0.5rem',
                        fontSize: '11px',
                      }}
                      formatter={(value) => [`${Number(value) > 0 ? '+' : ''}${value}`, 'Eval']}
                      labelFormatter={(_l, payload) => payload?.[0]?.payload?.label || ''}
                    />
                    <Area
                      type="monotone"
                      dataKey="eval"
                      stroke="#38bdf8"
                      fill="#38bdf8"
                      fillOpacity={0.2}
                      strokeWidth={1.75}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>

        {/* Right: Current Move Analysis + Move List + AI Coach */}
        <div className="space-y-4 lg:col-span-5">
          {/* Selected Move Card */}
          <div className="rounded-xl border border-slate-800 bg-[#141922] p-4">
            {practiceMode ? (
              <div>
                <h3 className="text-sm font-semibold text-emerald-300">
                  Línea de práctica ({practiceHistory.length} jugadas)
                </h3>
                <p className="mt-1 font-mono text-xs text-slate-300">
                  {practiceHistory.length > 0 ? practiceHistory.join(' ') : 'Haz tu primera jugada en el tablero.'}
                </p>
              </div>
            ) : currentAnalysis ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-base font-bold text-white">
                      {currentAnalysis.moveNumber}
                      {currentAnalysis.color === 'w' ? '.' : '...'} {currentAnalysis.san}
                    </span>
                    <span
                      className={`rounded-md px-2 py-0.5 text-xs font-semibold ${CLASS_BADGE[currentAnalysis.classification].bg} ${CLASS_BADGE[currentAnalysis.classification].color}`}
                    >
                      {CLASS_BADGE[currentAnalysis.classification].symbol}{' '}
                      {CLASS_BADGE[currentAnalysis.classification].label}
                    </span>
                  </div>
                  <span className="font-mono text-xs text-slate-300">
                    Eval: {formatEval(currentAnalysis.evalAfter, currentAnalysis.mateAfter)}
                  </span>
                </div>

                {currentAnalysis.opponentPrevSan && (
                  <p className="text-xs text-slate-400">
                    Respuesta a <strong className="font-mono text-slate-200">{currentAnalysis.opponentPrevSan}</strong> del rival · Fase:{' '}
                    <span className="capitalize text-slate-300">{currentAnalysis.phase}</span>
                  </p>
                )}

                {currentAnalysis.bestMoveSan &&
                  currentAnalysis.bestMoveSan !== currentAnalysis.san && (
                    <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-emerald-200">
                          Mejor jugada Stockfish:{' '}
                          <strong className="font-mono text-sm text-emerald-300">
                            {currentAnalysis.bestMoveSan}
                          </strong>
                        </span>
                        <span className="font-mono text-rose-300">
                          -{currentAnalysis.cpLoss} cp
                        </span>
                      </div>
                      {currentAnalysis.pvUci && (
                        <div className="mt-1 font-mono text-[11px] text-slate-300">
                          Línea: {pvUciToSan(currentAnalysis.fenBefore, currentAnalysis.pvUci, 6).join(' ')}
                        </div>
                      )}
                    </div>
                  )}
              </div>
            ) : (
              <p className="text-xs text-slate-400">
                {plyIndex === 0
                  ? 'Usa las flechas (← →) o haz clic en cualquier jugada para revisar la partida.'
                  : 'Pulsa "Analizar con Stockfish" arriba para ver evaluación centipawn, mejores jugadas y detectar tus blunders.'}
              </p>
            )}
          </div>

          {/* Moves List */}
          <div className="rounded-xl border border-slate-800 bg-[#141922] p-3">
            <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
              <span className="font-semibold text-white">Jugadas de la partida</span>
              <span>{totalPlies} medias jugadas</span>
            </div>
            <div className="max-h-64 overflow-y-auto pr-1">
              <div className="grid grid-cols-1 gap-0.5 font-mono text-xs">
                {Array.from({ length: Math.ceil(totalPlies / 2) }).map((_, moveRowIdx) => {
                  const whitePly = parsedPlies[moveRowIdx * 2];
                  const blackPly = parsedPlies[moveRowIdx * 2 + 1];
                  const wAnalysis = analyzedMoves[moveRowIdx * 2];
                  const bAnalysis = analyzedMoves[moveRowIdx * 2 + 1];

                  return (
                    <div
                      key={moveRowIdx}
                      className="grid grid-cols-12 items-center rounded px-1.5 py-0.5 hover:bg-slate-800/40"
                    >
                      <span className="col-span-2 text-slate-500">{moveRowIdx + 1}.</span>

                      {whitePly && (
                        <button
                          type="button"
                          onClick={() => {
                            setPracticeMode(false);
                            setPlyIndex(whitePly.ply);
                          }}
                          className={`col-span-5 flex items-center justify-between rounded px-2 py-1 text-left transition ${
                            plyIndex === whitePly.ply && !practiceMode
                              ? 'bg-emerald-500/25 text-white ring-1 ring-emerald-500/50'
                              : 'text-slate-200 hover:bg-slate-800'
                          }`}
                        >
                          <span>{whitePly.san}</span>
                          {wAnalysis && (
                            <span
                              className={`text-[10px] font-bold ${CLASS_BADGE[wAnalysis.classification].color}`}
                            >
                              {CLASS_BADGE[wAnalysis.classification].symbol}
                            </span>
                          )}
                        </button>
                      )}

                      {blackPly && (
                        <button
                          type="button"
                          onClick={() => {
                            setPracticeMode(false);
                            setPlyIndex(blackPly.ply);
                          }}
                          className={`col-span-5 flex items-center justify-between rounded px-2 py-1 text-left transition ${
                            plyIndex === blackPly.ply && !practiceMode
                              ? 'bg-emerald-500/25 text-white ring-1 ring-emerald-500/50'
                              : 'text-slate-200 hover:bg-slate-800'
                          }`}
                        >
                          <span>{blackPly.san}</span>
                          {bAnalysis && (
                            <span
                              className={`text-[10px] font-bold ${CLASS_BADGE[bAnalysis.classification].color}`}
                            >
                              {CLASS_BADGE[bAnalysis.classification].symbol}
                            </span>
                          )}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* AI Coach Panel */}
          <CoachPanel
            mode="position"
            title="Coach IA — Análisis de esta jugada"
            buttonLabel="¿Cuál era el mejor plan aquí?"
            context={coachContext}
          />
        </div>
      </div>
    </div>
  );
}

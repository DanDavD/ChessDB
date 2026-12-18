'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Chess } from 'chess.js';
import { Chessboard } from 'react-chessboard';
import {
  CheckCircle2,
  ChevronRight,
  Dumbbell,
  Eye,
  Flame,
  Lightbulb,
  Loader2,
  RotateCcw,
  Swords,
  XCircle,
} from 'lucide-react';
import { loadSavedUsername } from '@/lib/coach-storage';
import { getStockfishEngine } from '@/lib/stockfish-client';
import { formatEval, pvUciToSan } from '@/lib/chess-utils';
import { CoachPanel } from '@/components/CoachPanel';
import type { DrillRecord } from '@/lib/types';

function TrainerContent() {
  const searchParams = useSearchParams();
  const initialOppMove = searchParams.get('opponentMove') || '';
  const initialStruct = searchParams.get('structure') || '';

  const [drills, setDrills] = useState<DrillRecord[]>([]);
  const [filterStructures, setFilterStructures] = useState<{ tag: string; count: number }[]>([]);
  const [filterOppMoves, setFilterOppMoves] = useState<{ move: string; count: number }[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [structure, setStructure] = useState(initialStruct);
  const [opponentMove, setOpponentMove] = useState(initialOppMove);
  const [phase, setPhase] = useState('');
  const [classification, setClassification] = useState('');

  // Active drill state
  const [currentIndex, setCurrentIndex] = useState(0);
  const [boardFen, setBoardFen] = useState('');
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'checking' | 'solved' | 'wrong' | 'revealed'>('idle');
  const [feedback, setFeedback] = useState('');
  const [showHint, setShowHint] = useState(false);
  const [sparMode, setSparMode] = useState(false);
  const [sparThinking, setSparThinking] = useState(false);

  const loadDrills = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      const saved = loadSavedUsername();
      if (saved) params.set('username', saved);
      if (structure) params.set('structure', structure);
      if (opponentMove) params.set('opponentMove', opponentMove);
      if (phase) params.set('phase', phase);
      if (classification) params.set('classification', classification);

      const res = await fetch(`/api/drills?${params.toString()}`, { cache: 'no-store' });
      const data = await res.json();
      const list: DrillRecord[] = data.drills || [];
      setDrills(list);
      setFilterStructures(data.filters?.structures || []);
      setFilterOppMoves(data.filters?.opponentMoves || []);
      setCurrentIndex(0);
      if (list[0]) {
        setBoardFen(list[0].fen);
      }
      setStatus('idle');
      setFeedback('');
      setShowHint(false);
      setSparMode(false);
    } finally {
      setLoading(false);
    }
  }, [structure, opponentMove, phase, classification]);

  useEffect(() => {
    loadDrills();
  }, [loadDrills]);

  const currentDrill = drills[currentIndex] || null;

  function loadDrillAt(idx: number) {
    const target = drills[idx];
    if (!target) return;
    setCurrentIndex(idx);
    setBoardFen(target.fen);
    setSelectedSquare(null);
    setStatus('idle');
    setFeedback('');
    setShowHint(false);
    setSparMode(false);
  }

  async function recordAttempt(drillId: number, solved: boolean) {
    try {
      const res = await fetch(`/api/drills/${drillId}/attempt`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ solved }),
      });
      if (res.ok) {
        const updated = await res.json();
        setDrills((prev) =>
          prev.map((d) =>
            d.id === drillId
              ? {
                  ...d,
                  attempts: updated.attempts,
                  solvedCount: updated.solvedCount,
                  streak: updated.streak,
                }
              : d
          )
        );
      }
    } catch {
      // ignore
    }
  }

  async function handleUserMove(from: string, to: string): Promise<boolean> {
    if (!currentDrill) return false;
    if (status === 'checking' || sparThinking) return false;

    const chess = new Chess(boardFen || currentDrill.fen);
    let move;
    try {
      move = chess.move({ from, to, promotion: 'q' });
    } catch {
      return false;
    }
    if (!move) return false;

    const playedUci = `${move.from}${move.to}${move.promotion ?? ''}`;
    const newFen = chess.fen();
    setBoardFen(newFen);
    setSelectedSquare(null);

    // If sparring vs Stockfish after solving/revealing
    if (sparMode) {
      if (chess.isGameOver()) return true;
      setSparThinking(true);
      try {
        const ev = await getStockfishEngine().evaluate(newFen, 11);
        if (ev.bestMove && ev.bestMove.length >= 4) {
          const replyChess = new Chess(newFen);
          replyChess.move({
            from: ev.bestMove.slice(0, 2),
            to: ev.bestMove.slice(2, 4),
            promotion: ev.bestMove.length > 4 ? ev.bestMove[4] : 'q',
          });
          setBoardFen(replyChess.fen());
        }
      } finally {
        setSparThinking(false);
      }
      return true;
    }

    // Exact match with Stockfish best move!
    if (playedUci === currentDrill.bestUci) {
      setStatus('solved');
      setFeedback(
        `¡Exacto! ${move.san} es la mejor jugada según Stockfish 19 (en tu partida jugaste ${currentDrill.playedSan} y perdiste -${(currentDrill.cpLoss / 100).toFixed(1)}).`
      );
      void recordAttempt(currentDrill.id, true);
      return true;
    }

    // Check if user repeated the exact same blunder!
    if (move.san === currentDrill.playedSan) {
      setStatus('wrong');
      setFeedback(
        `Esa fue exactamente la jugada que hiciste en tu partida (${currentDrill.playedSan}, -${(currentDrill.cpLoss / 100).toFixed(1)}). ¡Intenta otra idea!`
      );
      void recordAttempt(currentDrill.id, false);
      setTimeout(() => setBoardFen(currentDrill.fen), 700);
      return true;
    }

    // Otherwise check with Stockfish live if this is an equally strong alternative!
    setStatus('checking');
    setFeedback('Evaluando tu jugada con Stockfish 19...');
    try {
      const ev = await getStockfishEngine().evaluate(newFen, 11);
      const userBeforeCp =
        currentDrill.userColor === 'white' ? currentDrill.evalBefore : -currentDrill.evalBefore;
      const userAfterCp = currentDrill.userColor === 'white' ? ev.cp : -ev.cp;
      const deltaLoss = Math.max(0, userBeforeCp - userAfterCp);

      if (deltaLoss <= 55) {
        setStatus('solved');
        setFeedback(
          `¡Muy bien! ${move.san} mantiene la posición (pérdida de solo ${Math.round(deltaLoss)} cp). La línea #1 del motor era ${currentDrill.bestSan}.`
        );
        void recordAttempt(currentDrill.id, true);
      } else {
        setStatus('wrong');
        setFeedback(
          `${move.san} cede ventaja (~${(deltaLoss / 100).toFixed(1)} peones vs la mejor jugada). Intenta de nuevo o pide una pista.`
        );
        void recordAttempt(currentDrill.id, false);
        setTimeout(() => setBoardFen(currentDrill.fen), 850);
      }
    } catch {
      setStatus('wrong');
      setFeedback(`No es la mejor jugada. Intenta de nuevo.`);
      setTimeout(() => setBoardFen(currentDrill.fen), 600);
    }

    return true;
  }

  const arrows = useMemo(() => {
    if (!currentDrill) return [];
    const list: { startSquare: string; endSquare: string; color: string }[] = [];
    if (status === 'solved' || status === 'revealed') {
      if (currentDrill.bestUci.length >= 4) {
        list.push({
          startSquare: currentDrill.bestUci.slice(0, 2),
          endSquare: currentDrill.bestUci.slice(2, 4),
          color: 'rgba(16, 185, 129, 0.85)',
        });
      }
    }
    return list;
  }, [currentDrill, status]);

  const squareStyles = useMemo(() => {
    const styles: Record<string, React.CSSProperties> = {};
    if (currentDrill?.opponentPrevUci && currentDrill.opponentPrevUci.length >= 4 && !sparMode) {
      styles[currentDrill.opponentPrevUci.slice(0, 2)] = {
        backgroundColor: 'rgba(244, 63, 94, 0.28)',
      };
      styles[currentDrill.opponentPrevUci.slice(2, 4)] = {
        backgroundColor: 'rgba(244, 63, 94, 0.45)',
      };
    }
    if (showHint && currentDrill?.bestUci && currentDrill.bestUci.length >= 2) {
      styles[currentDrill.bestUci.slice(0, 2)] = {
        backgroundColor: 'rgba(16, 185, 129, 0.55)',
      };
    }
    if (selectedSquare) {
      styles[selectedSquare] = { backgroundColor: 'rgba(56, 189, 248, 0.45)' };
    }
    return styles;
  }, [currentDrill, showHint, selectedSquare, sparMode]);

  const coachContext = useMemo(() => {
    if (!currentDrill) return {};
    return {
      openingName: currentDrill.openingName,
      structureTag: currentDrill.structureTag,
      userColor: currentDrill.userColor,
      moveNumber: currentDrill.moveNumber,
      phase: currentDrill.phase,
      fen: currentDrill.fen,
      opponentPrevSan: currentDrill.opponentPrevSan,
      playedSan: currentDrill.playedSan,
      classification: currentDrill.classification,
      cpLoss: currentDrill.cpLoss,
      bestMoveSan: currentDrill.bestSan,
      pvSan: pvUciToSan(currentDrill.fen, currentDrill.pvUci, 6),
      evalBeforeFormatted: formatEval(currentDrill.evalBefore),
      evalAfterFormatted: formatEval(currentDrill.evalAfter),
    };
  }, [currentDrill]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-white">
            <Dumbbell className="h-5 w-5 text-emerald-400" />
            Entrenador Personal de Blunders & Debilidades
          </h1>
          <p className="text-xs text-slate-400">
            Repite las posiciones exactas de tus partidas de Chess.com donde perdiste ventaja hasta corregir el patrón.
          </p>
        </div>
        <div className="text-xs text-slate-400">
          {drills.length > 0 ? `Ejercicio ${currentIndex + 1} de ${drills.length}` : '0 ejercicios'}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-[#141922] p-3">
        <select
          value={structure}
          onChange={(e) => setStructure(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200"
        >
          <option value="">Todos los sistemas (KID / KIA / etc.)</option>
          {filterStructures.map((s) => (
            <option key={s.tag} value={s.tag}>
              {s.tag} ({s.count})
            </option>
          ))}
        </select>

        <select
          value={opponentMove}
          onChange={(e) => setOpponentMove(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200"
        >
          <option value="">Cualquier jugada rival</option>
          {filterOppMoves.map((m) => (
            <option key={m.move} value={m.move}>
              Tras {m.move} del rival ({m.count})
            </option>
          ))}
        </select>

        <select
          value={phase}
          onChange={(e) => setPhase(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200"
        >
          <option value="">Todas las fases</option>
          <option value="opening">Apertura</option>
          <option value="middlegame">Medio Juego</option>
          <option value="endgame">Final</option>
        </select>

        <select
          value={classification}
          onChange={(e) => setClassification(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200"
        >
          <option value="">Blunders y Errores</option>
          <option value="blunder">Solo Blunders (??)</option>
          <option value="mistake">Solo Errores (?)</option>
        </select>

        {(structure || opponentMove || phase || classification) && (
          <button
            type="button"
            onClick={() => {
              setStructure('');
              setOpponentMove('');
              setPhase('');
              setClassification('');
            }}
            className="text-xs text-emerald-400 hover:underline"
          >
            Limpiar filtros
          </button>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20 text-sm text-slate-400">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-400" /> Cargando tus ejercicios...
        </div>
      ) : !currentDrill ? (
        <div className="rounded-2xl border border-dashed border-slate-700 bg-[#141922]/60 p-10 text-center">
          <Dumbbell className="mx-auto h-10 w-10 text-slate-500" />
          <h2 className="mt-3 text-base font-semibold text-white">
            Aún no hay ejercicios para este filtro
          </h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-slate-400">
            Ve al{' '}
            <Link href="/" className="text-emerald-400 underline">
              Dashboard
            </Link>{' '}
            y pulsa <strong>&quot;Analizar pendientes con Stockfish&quot;</strong>. Cada blunder o error de tus partidas se convertirá automáticamente en un ejercicio interactivo aquí.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Interactive Puzzle Board */}
          <div className="space-y-3 lg:col-span-6">
            <div className="max-w-[520px] overflow-hidden rounded-xl border border-slate-700/80 shadow-2xl">
              <Chessboard
                options={{
                  id: 'blunder-trainer-board',
                  position: boardFen || currentDrill.fen,
                  boardOrientation: currentDrill.userColor,
                  allowDragging: status !== 'checking' && !sparThinking,
                  arrows,
                  squareStyles,
                  darkSquareStyle: { backgroundColor: '#739552' },
                  lightSquareStyle: { backgroundColor: '#ebecd0' },
                  onPieceDrop: ({ sourceSquare, targetSquare }) => {
                    if (!targetSquare) return false;
                    void handleUserMove(sourceSquare, targetSquare);
                    return true;
                  },
                  onSquareClick: ({ square }) => {
                    if (status === 'checking' || sparThinking) return;
                    if (!selectedSquare) {
                      setSelectedSquare(square);
                    } else if (selectedSquare === square) {
                      setSelectedSquare(null);
                    } else {
                      void handleUserMove(selectedSquare, square).then((ok) => {
                        if (!ok) setSelectedSquare(square);
                      });
                    }
                  },
                }}
              />
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-2 max-w-[520px]">
              <button
                type="button"
                onClick={() => setShowHint(true)}
                className="flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-500/20"
              >
                <Lightbulb className="h-3.5 w-3.5" /> Pista
              </button>

              <button
                type="button"
                onClick={() => {
                  setStatus('revealed');
                  setBoardFen(currentDrill.fen);
                  setFeedback(
                    `La mejor jugada era ${currentDrill.bestSan}. Línea principal: ${pvUciToSan(currentDrill.fen, currentDrill.pvUci, 5).join(' ')}`
                  );
                }}
                className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
              >
                <Eye className="h-3.5 w-3.5" /> Ver solución
              </button>

              <button
                type="button"
                onClick={() => {
                  setSparMode((prev) => !prev);
                  setBoardFen(currentDrill.fen);
                  setStatus('idle');
                  setFeedback('');
                }}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
                  sparMode
                    ? 'bg-emerald-500 text-slate-950 font-semibold'
                    : 'border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                }`}
              >
                <Swords className="h-3.5 w-3.5" />{' '}
                {sparMode ? 'Jugando vs Stockfish' : 'Jugar desde aquí vs SF'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setBoardFen(currentDrill.fen);
                  setStatus('idle');
                  setFeedback('');
                }}
                className="rounded-lg border border-slate-700 p-1.5 text-slate-400 hover:text-white"
                title="Reiniciar posición"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => loadDrillAt((currentIndex + 1) % drills.length)}
                className="ml-auto flex items-center gap-1 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
              >
                Siguiente <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Right Panel: Challenge Context + Feedback + AI Coach */}
          <div className="space-y-4 lg:col-span-6">
            <div className="rounded-2xl border border-slate-800 bg-[#141922] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-300">
                    {currentDrill.structureTag}
                  </span>
                  <span className="rounded-md bg-slate-800 px-2 py-0.5 text-xs text-slate-300 capitalize">
                    {currentDrill.phase}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-amber-300">
                  <Flame className="h-3.5 w-3.5" /> Racha: {currentDrill.streak} · Resuelto{' '}
                  {currentDrill.solvedCount}/{currentDrill.attempts}
                </div>
              </div>

              <div>
                <h2 className="text-base font-bold text-white">
                  Tu turno ({currentDrill.userColor === 'white' ? 'Blancas' : 'Negras'}) — Jugada #
                  {currentDrill.moveNumber}
                </h2>
                <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                  Partida vs <strong>{currentDrill.opponentUsername}</strong> ({currentDrill.openingName}).
                  {currentDrill.opponentPrevSan && (
                    <>
                      {' '}
                      Tu rival acaba de jugar{' '}
                      <span className="rounded bg-rose-500/20 px-1.5 py-0.5 font-mono font-bold text-rose-300">
                        {currentDrill.opponentPrevSan}
                      </span>{' '}
                      (resaltado en rojo).
                    </>
                  )}{' '}
                  En la partida jugaste{' '}
                  <span className="font-mono font-semibold text-rose-400">
                    {currentDrill.playedSan}
                    {currentDrill.classification === 'blunder' ? '??' : '?'}
                  </span>{' '}
                  y perdiste <strong>-{(currentDrill.cpLoss / 100).toFixed(1)} peones</strong>. Encuentra una jugada mucho mejor.
                </p>
              </div>

              {feedback && (
                <div
                  className={`flex items-start gap-2 rounded-xl border p-3 text-xs ${
                    status === 'solved'
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                      : status === 'wrong'
                        ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                        : 'border-sky-500/40 bg-sky-500/10 text-sky-200'
                  }`}
                >
                  {status === 'solved' ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  ) : status === 'wrong' ? (
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  ) : (
                    <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-sky-400" />
                  )}
                  <span>{feedback}</span>
                </div>
              )}

              <div className="flex items-center justify-between pt-1 text-xs">
                <Link
                  href={`/games/${encodeURIComponent(currentDrill.gameId)}`}
                  className="text-sky-400 hover:underline"
                >
                  Abrir partida completa en Game Review →
                </Link>
              </div>
            </div>

            <CoachPanel
              mode="position"
              title="Coach IA — Aprende por qué fallaste aquí"
              buttonLabel="Explicar el error y la mejor jugada"
              context={coachContext}
            />
          </div>
        </div>
      )}
    </div>
  );
}

export default function TrainerPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-20 text-sm text-slate-400">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-400" /> Cargando entrenador...
        </div>
      }
    >
      <TrainerContent />
    </Suspense>
  );
}

'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Chess } from 'chess.js';
import { Chessboard } from 'react-chessboard';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  Flame,
  Lightbulb,
  Loader2,
  Puzzle,
  RotateCcw,
  Swords,
  XCircle,
} from 'lucide-react';
import { loadSavedUsername } from '@/lib/coach-storage';
import { getStockfishEngine } from '@/lib/stockfish-client';
import { formatEval, pvUciToSan } from '@/lib/chess-utils';
import { playChessSound, playSoundForMove } from '@/lib/chess-sounds';
import { getLevyLine, speakLevy } from '@/lib/coach-levy';
import { CoachPanel } from '@/components/CoachPanel';
import { CoachAvatar, MoveBadge, PawnAvatar } from '@/components/ChessComUI';
import type { DrillRecord } from '@/lib/types';

function TrainerContent() {
  const searchParams = useSearchParams();
  const initialOppMove = searchParams.get('opponentMove') || '';
  const initialStruct = searchParams.get('structure') || '';

  const [drills, setDrills] = useState<DrillRecord[]>([]);
  const [filterStructures, setFilterStructures] = useState<{ tag: string; count: number }[]>([]);
  const [filterOppMoves, setFilterOppMoves] = useState<{ move: string; count: number }[]>([]);
  const [loading, setLoading] = useState(true);

  const [structure, setStructure] = useState(initialStruct);
  const [opponentMove, setOpponentMove] = useState(initialOppMove);
  const [phase, setPhase] = useState('');
  const [classification, setClassification] = useState('');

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
      if (list[0]) setBoardFen(list[0].fen);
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
    playSoundForMove(move);
    setBoardFen(newFen);
    setSelectedSquare(null);

    if (sparMode) {
      if (chess.isGameOver()) return true;
      setSparThinking(true);
      try {
        const ev = await getStockfishEngine().evaluate(newFen, 11);
        if (ev.bestMove && ev.bestMove.length >= 4) {
          const replyChess = new Chess(newFen);
          const reply = replyChess.move({
            from: ev.bestMove.slice(0, 2),
            to: ev.bestMove.slice(2, 4),
            promotion: ev.bestMove.length > 4 ? ev.bestMove[4] : 'q',
          });
          if (reply) playSoundForMove(reply);
          setBoardFen(replyChess.fen());
        }
      } finally {
        setSparThinking(false);
      }
      return true;
    }

    if (playedUci === currentDrill.bestUci) {
      playChessSound('success');
      const line = `${getLevyLine('best')} ${move.san} is the top engine move (in your game you played ${currentDrill.playedSan}).`;
      setStatus('solved');
      setFeedback(line);
      speakLevy(line);
      void recordAttempt(currentDrill.id, true);
      return true;
    }

    if (move.san === currentDrill.playedSan) {
      playChessSound('error');
      const line = `Hold on — ${currentDrill.playedSan} is the exact mistake from your game (-${(currentDrill.cpLoss / 100).toFixed(1)}). Try a stronger idea!`;
      setStatus('wrong');
      setFeedback(line);
      speakLevy(line);
      void recordAttempt(currentDrill.id, false);
      setTimeout(() => setBoardFen(currentDrill.fen), 700);
      return true;
    }

    setStatus('checking');
    setFeedback('Checking your move with Stockfish 19...');
    try {
      const ev = await getStockfishEngine().evaluate(newFen, 11);
      const userBeforeCp =
        currentDrill.userColor === 'white' ? currentDrill.evalBefore : -currentDrill.evalBefore;
      const userAfterCp = currentDrill.userColor === 'white' ? ev.cp : -ev.cp;
      const deltaLoss = Math.max(0, userBeforeCp - userAfterCp);

      if (deltaLoss <= 55) {
        playChessSound('success');
        const line = `${getLevyLine('excellent')} ${move.san} keeps everything solid (top engine line was ${currentDrill.bestSan}).`;
        setStatus('solved');
        setFeedback(line);
        speakLevy(line);
        void recordAttempt(currentDrill.id, true);
      } else {
        playChessSound('error');
        const line = `${getLevyLine('mistake')} ${move.san} drops ~${(deltaLoss / 100).toFixed(1)} pawns. Give it another look!`;
        setStatus('wrong');
        setFeedback(line);
        speakLevy(line);
        void recordAttempt(currentDrill.id, false);
        setTimeout(() => setBoardFen(currentDrill.fen), 850);
      }
    } catch {
      setStatus('wrong');
      setFeedback('Not the best move. Try again!');
      setTimeout(() => setBoardFen(currentDrill.fen), 600);
    }

    return true;
  }

  const arrows = useMemo(() => {
    if (!currentDrill) return [];
    if ((status === 'solved' || status === 'revealed') && currentDrill.bestUci.length >= 4) {
      return [
        {
          startSquare: currentDrill.bestUci.slice(0, 2),
          endSquare: currentDrill.bestUci.slice(2, 4),
          color: 'rgba(129, 182, 76, 0.9)',
        },
      ];
    }
    return [];
  }, [currentDrill, status]);

  const squareStyles = useMemo(() => {
    const styles: Record<string, React.CSSProperties> = {};
    if (currentDrill?.opponentPrevUci && currentDrill.opponentPrevUci.length >= 4 && !sparMode) {
      styles[currentDrill.opponentPrevUci.slice(0, 2)] = {
        backgroundColor: 'rgba(229, 143, 42, 0.42)',
      };
      styles[currentDrill.opponentPrevUci.slice(2, 4)] = {
        backgroundColor: 'rgba(229, 143, 42, 0.62)',
      };
    }
    if (showHint && currentDrill?.bestUci && currentDrill.bestUci.length >= 2) {
      styles[currentDrill.bestUci.slice(0, 2)] = {
        backgroundColor: 'rgba(129, 182, 76, 0.65)',
      };
    }
    if (selectedSquare) {
      styles[selectedSquare] = { backgroundColor: 'rgba(245, 246, 130, 0.55)' };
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
    <div className="space-y-4">
      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#262522] px-4 py-3">
        <div className="flex items-center gap-2">
          <Puzzle className="h-5 w-5 text-[#f58220]" />
          <h1 className="text-base font-black text-white">Blunder Puzzles</h1>
          <span className="rounded bg-[#312f2c] px-2 py-0.5 text-xs font-bold text-[#9d9b98]">
            {drills.length > 0 ? `${currentIndex + 1} / ${drills.length}` : '0'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={structure}
            onChange={(e) => setStructure(e.target.value)}
            className="rounded-md border border-[#3d3b37] bg-[#1e1d1a] px-2.5 py-1.5 text-xs font-semibold text-[#d6d5d1]"
          >
            <option value="">All Systems</option>
            {filterStructures.map((s) => (
              <option key={s.tag} value={s.tag}>
                {s.tag} ({s.count})
              </option>
            ))}
          </select>

          <select
            value={opponentMove}
            onChange={(e) => setOpponentMove(e.target.value)}
            className="rounded-md border border-[#3d3b37] bg-[#1e1d1a] px-2.5 py-1.5 text-xs font-semibold text-[#d6d5d1]"
          >
            <option value="">Any Opponent Move</option>
            {filterOppMoves.map((m) => (
              <option key={m.move} value={m.move}>
                After {m.move} ({m.count})
              </option>
            ))}
          </select>

          <select
            value={phase}
            onChange={(e) => setPhase(e.target.value)}
            className="rounded-md border border-[#3d3b37] bg-[#1e1d1a] px-2.5 py-1.5 text-xs font-semibold text-[#d6d5d1]"
          >
            <option value="">All Phases</option>
            <option value="opening">Opening</option>
            <option value="middlegame">Middlegame</option>
            <option value="endgame">Endgame</option>
          </select>

          <select
            value={classification}
            onChange={(e) => setClassification(e.target.value)}
            className="rounded-md border border-[#3d3b37] bg-[#1e1d1a] px-2.5 py-1.5 text-xs font-semibold text-[#d6d5d1]"
          >
            <option value="">All Errors</option>
            <option value="blunder">Blunders (??)</option>
            <option value="mistake">Mistakes (?)</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20 text-sm text-[#9d9b98]">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-[#81b64c]" /> Loading your puzzles...
        </div>
      ) : !currentDrill ? (
        <div className="rounded-lg bg-[#262522] p-10 text-center">
          <Puzzle className="mx-auto h-10 w-10 text-[#f58220]" />
          <h2 className="mt-3 text-base font-bold text-white">No drills for this filter yet</h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-[#9d9b98]">
            Analyze more games with Stockfish 19 on the{' '}
            <Link href="/" className="font-bold text-[#81b64c] underline">
              Overview
            </Link>{' '}
            page to automatically populate your blunder puzzles.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* LEFT: Chess.com Puzzle Board (7/12) */}
          <div className="space-y-2 lg:col-span-7">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2.5">
                <PawnAvatar size={32} dark />
                <div className="text-sm font-bold text-white">
                  {currentDrill.opponentUsername}
                  <span className="ml-2 text-xs font-normal text-[#9d9b98]">
                    {currentDrill.openingName}
                  </span>
                </div>
              </div>
              <span className="rounded bg-[#262522] px-2 py-1 text-xs font-bold text-[#81b64c]">
                {currentDrill.structureTag}
              </span>
            </div>

            <div className="max-w-[560px] overflow-hidden rounded-[4px] shadow-2xl">
              <Chessboard
                key={`puzzle-${currentDrill.id}`}
                options={{
                  id: `chesscom-puzzle-board-${currentDrill.id}`,
                  position: boardFen || currentDrill.fen,
                  boardOrientation: currentDrill.userColor,
                  allowDragging: status !== 'checking' && !sparThinking,
                  animationDurationInMs: 160,
                  arrows,
                  squareStyles,
                  darkSquareStyle: { backgroundColor: '#779556' },
                  lightSquareStyle: { backgroundColor: '#ebecd0' },
                  squareRenderer: ({ piece, square, children }) => (
                    <div className="relative h-full w-full">
                      {children}
                      {piece && status === 'solved' && currentDrill.bestUci.slice(2, 4) === square && (
                        <div className="pointer-events-none absolute -right-1 -top-1 z-20">
                          <MoveBadge classification="best" size="board" />
                        </div>
                      )}
                    </div>
                  ),
                  onPieceDrop: ({ sourceSquare, targetSquare }) => {
                    if (!targetSquare) return false;
                    void handleUserMove(sourceSquare, targetSquare);
                    return true;
                  },
                  onSquareClick: ({ square }) => {
                    if (status === 'checking' || sparThinking) return;
                    if (!selectedSquare) setSelectedSquare(square);
                    else if (selectedSquare === square) setSelectedSquare(null);
                    else {
                      void handleUserMove(selectedSquare, square).then((ok) => {
                        if (!ok) setSelectedSquare(square);
                      });
                    }
                  },
                }}
              />
            </div>

            <div className="flex items-center justify-between px-1 max-w-[560px]">
              <div className="flex items-center gap-2">
                <PawnAvatar size={32} />
                <span className="text-sm font-bold text-white capitalize">
                  {currentDrill.username} ({currentDrill.userColor})
                </span>
              </div>
              <span className="flex items-center gap-1 text-xs font-bold text-[#f58220]">
                <Flame className="h-4 w-4" /> Streak {currentDrill.streak} · {currentDrill.solvedCount}/
                {currentDrill.attempts}
              </span>
            </div>
          </div>

          {/* RIGHT: Chess.com Coach Puzzle Panel (5/12) */}
          <div className="space-y-4 lg:col-span-5">
            <div className="rounded-lg bg-[#262522] p-4 shadow-xl">
              <div className="flex items-start gap-3">
                <CoachAvatar size={56} />
                <div className="relative flex-1 rounded-xl bg-white p-3.5 text-[#262522] shadow-sm">
                  <span
                    className="absolute -left-2 top-5 h-0 w-0 border-y-[6px] border-r-[8px] border-y-transparent border-r-white"
                    aria-hidden="true"
                  />
                  <div className="flex items-center gap-2">
                    <MoveBadge classification={currentDrill.classification} size="sm" />
                    <span className="text-[13px] font-extrabold">
                      Move #{currentDrill.moveNumber} — Fix your mistake!
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#4b4946]">
                    {currentDrill.opponentPrevSan && (
                      <>
                        Opponent just played{' '}
                        <strong className="font-mono text-[#ca3431]">
                          {currentDrill.opponentPrevSan}
                        </strong>
                        .{' '}
                      </>
                    )}
                    In your game you played{' '}
                    <strong className="font-mono text-[#ca3431]">
                      {currentDrill.playedSan}
                    </strong>{' '}
                    (-{(currentDrill.cpLoss / 100).toFixed(1)}). Find a stronger move!
                  </p>
                </div>
              </div>

              {feedback && (
                <div
                  className={`mt-3 flex items-start gap-2 rounded-md p-3 text-xs font-semibold ${
                    status === 'solved'
                      ? 'bg-[#81b64c]/20 text-[#d5f0b8] ring-1 ring-[#81b64c]/50'
                      : status === 'wrong'
                        ? 'bg-[#ca3431]/20 text-[#f5b0ae] ring-1 ring-[#ca3431]/50'
                        : 'bg-[#312f2c] text-[#d6d5d1]'
                  }`}
                >
                  {status === 'solved' ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#81b64c]" />
                  ) : status === 'wrong' ? (
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#ca3431]" />
                  ) : (
                    <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-[#81b64c]" />
                  )}
                  <span>{feedback}</span>
                </div>
              )}

              {/* Chess.com 3D Action Buttons */}
              <div className="mt-4 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowHint(true)}
                  className="btn-chess-dark flex items-center justify-center gap-1.5 rounded-md py-2.5 text-xs"
                >
                  <Lightbulb className="h-4 w-4 text-[#f0c15c]" /> Hint
                </button>
                <button
                  type="button"
                  onClick={() => loadDrillAt((currentIndex + 1) % drills.length)}
                  className="btn-chess-green flex items-center justify-center gap-1.5 rounded-md py-2.5 text-xs"
                >
                  <ArrowRight className="h-4 w-4" /> Next Puzzle
                </button>
              </div>

              <div className="mt-2.5 grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setStatus('revealed');
                    setBoardFen(currentDrill.fen);
                    setFeedback(
                      `Best move: ${currentDrill.bestSan}. Line: ${pvUciToSan(currentDrill.fen, currentDrill.pvUci, 5).join(' ')}`
                    );
                  }}
                  className="btn-chess-dark flex items-center justify-center gap-1 rounded py-2 text-[11px]"
                >
                  <Eye className="h-3.5 w-3.5" /> Solution
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSparMode((prev) => !prev);
                    setBoardFen(currentDrill.fen);
                    setStatus('idle');
                    setFeedback('');
                  }}
                  className={`flex items-center justify-center gap-1 rounded py-2 text-[11px] font-bold ${
                    sparMode ? 'btn-chess-green' : 'btn-chess-dark'
                  }`}
                >
                  <Swords className="h-3.5 w-3.5" /> {sparMode ? 'Sparring' : 'Play vs SF'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setBoardFen(currentDrill.fen);
                    setStatus('idle');
                    setFeedback('');
                  }}
                  className="btn-chess-dark flex items-center justify-center gap-1 rounded py-2 text-[11px]"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Retry
                </button>
              </div>

              <div className="mt-3 text-center">
                <Link
                  href={`/games/${encodeURIComponent(currentDrill.gameId)}`}
                  className="text-xs font-bold text-[#81b64c] hover:underline"
                >
                  Open full game in Game Review →
                </Link>
              </div>
            </div>

            <CoachPanel
              mode="position"
              compact
              headline="Want to know why this move works?"
              buttonLabel="Explain Move"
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
        <div className="flex items-center justify-center py-20 text-sm text-[#9d9b98]">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-[#81b64c]" /> Loading Puzzles...
        </div>
      }
    >
      <TrainerContent />
    </Suspense>
  );
}

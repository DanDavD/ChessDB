'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { Chess } from 'chess.js';
import { Chessboard } from 'react-chessboard';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cpu,
  ExternalLink,
  FlipVertical2,
  KeyRound,
  Lightbulb,
  Loader2,
  Play,
  RotateCcw,
  Send,
  Star,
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
import {
  CHESSCOM_BADGE_META,
  CoachAvatar,
  MoveBadge,
  PawnAvatar,
} from '@/components/ChessComUI';
import { renderCoachText } from '@/components/CoachPanel';
import { analyzeGameWithStockfish, getStockfishEngine } from '@/lib/stockfish-client';
import { loadCoachSettings } from '@/lib/coach-storage';
import { extractClockSecondsFromPgn, formatEval, pvUciToSan } from '@/lib/chess-utils';
import type { GameMoveRecord, GameRecord } from '@/lib/types';

interface ParsedPly {
  ply: number;
  moveNumber: number;
  color: 'w' | 'b';
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  clockSeconds: number | null;
}

function formatClock(sec: number | null | undefined): string {
  if (sec === null || sec === undefined || Number.isNaN(sec)) return '--:--';
  const total = Math.max(0, Math.floor(sec));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export default function GameReviewPage() {
  const params = useParams<{ id: string }>();
  const gameId = decodeURIComponent(params.id);

  const [game, setGame] = useState<GameRecord | null>(null);
  const [analyzedMoves, setAnalyzedMoves] = useState<GameMoveRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [plyIndex, setPlyIndex] = useState(0);
  const [orientation, setOrientation] = useState<'white' | 'black'>('white');

  // Stockfish analysis runner
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzePct, setAnalyzePct] = useState(0);
  const [depth, setDepth] = useState(11);

  // Practice vs Stockfish mode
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

  // Inline AI Coach "Explain" state
  const [coachLoading, setCoachLoading] = useState(false);
  const [coachReply, setCoachReply] = useState('');
  const [coachError, setCoachError] = useState('');
  const [coachQuestion, setCoachQuestion] = useState('');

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

  // Clear AI coach explanation and auto-scroll active move into view
  useEffect(() => {
    setCoachReply('');
    setCoachError('');
    if (plyIndex > 0) {
      const el = document.getElementById(`ply-btn-${plyIndex}`);
      el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [plyIndex]);

  const parsedPlies = useMemo<ParsedPly[]>(() => {
    if (!game?.pgn) return [];
    try {
      const chess = new Chess();
      chess.loadPgn(game.pgn);
      const history = chess.history({ verbose: true });
      const clocks = extractClockSecondsFromPgn(game.pgn);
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
          clockSeconds: clocks[idx] ?? null,
        };
      });
    } catch {
      return [];
    }
  }, [game?.pgn]);

  const totalPlies = parsedPlies.length;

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

  // Latest known clocks for White & Black at current ply
  const { whiteClock, blackClock } = useMemo(() => {
    let w: number | null = null;
    let b: number | null = null;
    for (let i = 0; i < plyIndex; i++) {
      const p = parsedPlies[i];
      if (!p) continue;
      if (p.color === 'w' && p.clockSeconds !== null) w = p.clockSeconds;
      if (p.color === 'b' && p.clockSeconds !== null) b = p.clockSeconds;
    }
    return { whiteClock: w, blackClock: b };
  }, [parsedPlies, plyIndex]);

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

  // Destination square for floating Chess.com move badge
  const badgeTargetSquare = !practiceMode && currentAnalysis && currentAnalysis.uci.length >= 4
    ? currentAnalysis.uci.slice(2, 4)
    : null;

  const arrows = useMemo(() => {
    if (practiceMode || !currentAnalysis) return [];
    const list: { startSquare: string; endSquare: string; color: string }[] = [];
    // Show Stockfish recommended move arrow in Chess.com warm orange/green if player missed it
    if (
      currentAnalysis.bestMoveUci &&
      currentAnalysis.bestMoveUci.length >= 4 &&
      currentAnalysis.bestMoveUci !== currentAnalysis.uci &&
      (currentAnalysis.classification === 'blunder' ||
        currentAnalysis.classification === 'mistake' ||
        currentAnalysis.classification === 'inaccuracy')
    ) {
      list.push({
        startSquare: currentAnalysis.bestMoveUci.slice(0, 2),
        endSquare: currentAnalysis.bestMoveUci.slice(2, 4),
        color: 'rgba(129, 182, 76, 0.85)',
      });
    } else if (currentAnalysis.uci.length >= 4 && currentAnalysis.classification === 'best') {
      list.push({
        startSquare: currentAnalysis.uci.slice(0, 2),
        endSquare: currentAnalysis.uci.slice(2, 4),
        color: 'rgba(240, 173, 78, 0.78)',
      });
    }
    return list;
  }, [practiceMode, currentAnalysis]);

  const squareStyles = useMemo(() => {
    const styles: Record<string, React.CSSProperties> = {};
    if (!practiceMode && currentPly && currentPly.uci.length >= 4) {
      const isMistake =
        currentAnalysis?.classification === 'blunder' ||
        currentAnalysis?.classification === 'mistake';
      styles[currentPly.uci.slice(0, 2)] = {
        backgroundColor: isMistake ? 'rgba(229, 143, 42, 0.42)' : 'rgba(245, 246, 130, 0.45)',
      };
      styles[currentPly.uci.slice(2, 4)] = {
        backgroundColor: isMistake ? 'rgba(229, 143, 42, 0.6)' : 'rgba(245, 246, 130, 0.62)',
      };
    }
    if (practiceMode && selectedSquare) {
      styles[selectedSquare] = { backgroundColor: 'rgba(129, 182, 76, 0.55)' };
    }
    return styles;
  }, [practiceMode, currentPly, currentAnalysis, selectedSquare]);

  // Bicolor Chess.com eval chart data (positive white fill, negative dark fill)
  const evalChartData = useMemo(() => {
    return analyzedMoves.map((m) => {
      const val = Math.max(-8, Math.min(8, Number((m.evalAfter / 100).toFixed(2))));
      return {
        ply: m.ply,
        label: `${m.moveNumber}${m.color === 'w' ? '.' : '...'} ${m.san}`,
        eval: val,
      };
    });
  }, [analyzedMoves]);

  async function handleRunAnalysis() {
    if (!game || analyzing) return;
    setAnalyzing(true);
    setAnalyzePct(0);
    setError('');
    try {
      await analyzeGameWithStockfish(
        { id: game.id, pgn: game.pgn, userColor: game.userColor },
        { depth, onProgress: (pct) => setAnalyzePct(pct) }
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
    if (next) setPlyIndex(next.ply);
    else {
      const first = analyzedMoves.find(
        (m) =>
          m.isUserMove && (m.classification === 'blunder' || m.classification === 'mistake')
      );
      if (first) setPlyIndex(first.ply);
    }
  }

  function startPracticeFromHere(beforeCurrentMove = false) {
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

      setPracticeThinking(true);
      const ev = await getStockfishEngine().evaluate(afterUserFen, 11);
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

  async function handleExplainWithCoach(customQ?: string) {
    if (!game || coachLoading) return;
    setCoachLoading(true);
    setCoachError('');
    try {
      const m = currentAnalysis || analyzedMoves[plyIndex] || null;
      const settings = loadCoachSettings();
      const res = await fetch('/api/coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: settings.provider,
          apiKey: settings.apiKey,
          model: settings.model,
          mode: 'position',
          question: customQ || coachQuestion || undefined,
          context: {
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
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCoachError(data.error || 'No se pudo consultar al Coach IA');
      } else {
        setCoachReply(data.reply || '');
        if (customQ) setCoachQuestion('');
      }
    } catch (err) {
      setCoachError(err instanceof Error ? err.message : 'Error de red');
    } finally {
      setCoachLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24 text-sm text-[#9d9b98]">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-[#81b64c]" /> Loading Game Review...
      </div>
    );
  }

  if (error || !game) {
    return (
      <div className="rounded-lg bg-[#262522] p-6 text-sm text-[#f5b0ae]">
        {error || 'Game not found.'}{' '}
        <Link href="/games" className="text-[#81b64c] underline">
          Back to Games
        </Link>
      </div>
    );
  }

  // Player bars based on orientation
  const topPlayer =
    orientation === 'white'
      ? {
          name: game.userColor === 'black' ? game.username : game.opponentUsername,
          rating: game.userColor === 'black' ? game.userRating : game.opponentRating,
          clock: blackClock,
          isDark: true,
        }
      : {
          name: game.userColor === 'white' ? game.username : game.opponentUsername,
          rating: game.userColor === 'white' ? game.userRating : game.opponentRating,
          clock: whiteClock,
          isDark: true,
        };

  const bottomPlayer =
    orientation === 'white'
      ? {
          name: game.userColor === 'white' ? game.username : game.opponentUsername,
          rating: game.userColor === 'white' ? game.userRating : game.opponentRating,
          clock: whiteClock,
          isDark: false,
        }
      : {
          name: game.userColor === 'black' ? game.username : game.opponentUsername,
          rating: game.userColor === 'black' ? game.userRating : game.opponentRating,
          clock: blackClock,
          isDark: false,
        };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* LEFT / CENTER: Chess.com Board + Eval Bar + Player Clock Bars (7/12) */}
      <div className="space-y-2 lg:col-span-7">
        {/* Top Player Bar (exact Image 4!) */}
        <div className="flex items-center justify-between pl-8 pr-1">
          <div className="flex items-center gap-2.5">
            <PawnAvatar size={34} dark={topPlayer.isDark} />
            <div>
              <div className="flex items-center gap-1.5 text-sm font-bold text-white">
                <span>{topPlayer.name}</span>
                <span className="text-xs font-normal text-[#9d9b98]">({topPlayer.rating})</span>
              </div>
              <div className="text-[11px] text-[#8b8987]">{game.openingName}</div>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded bg-[#262522] px-3 py-1.5 font-mono text-sm font-bold text-[#d6d5d1]">
            <Clock className="h-3.5 w-3.5 text-[#8b8987]" />
            <span>{formatClock(topPlayer.clock)}</span>
          </div>
        </div>

        {/* Practice Banner if active */}
        {practiceMode && (
          <div className="ml-8 flex flex-wrap items-center justify-between gap-2 rounded-md bg-[#263829] px-3 py-2 text-xs text-white ring-1 ring-[#81b64c]/50">
            <span className="flex items-center gap-1.5 font-bold">
              <Swords className="h-4 w-4 text-[#81b64c]" />
              {practiceThinking
                ? 'Stockfish 19 thinking...'
                : 'Practice vs Stockfish 19 — make a move'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setPracticeFen(practiceStartFen);
                  setPracticeHistory([]);
                }}
                className="btn-chess-dark flex items-center gap-1 rounded px-2 py-1 text-[11px]"
              >
                <RotateCcw className="h-3 w-3" /> Reset
              </button>
              <button
                type="button"
                onClick={() => setPracticeMode(false)}
                className="btn-chess-green rounded px-2.5 py-1 text-[11px]"
              >
                Exit Practice
              </button>
            </div>
          </div>
        )}

        {/* EvalBar + Classic Green Chessboard */}
        <div className="flex items-stretch gap-2">
          <div className="h-[360px] sm:h-[500px] lg:h-[550px]">
            <EvalBar cp={displayedEvalCp} mate={displayedEvalMate} orientation={orientation} />
          </div>

          <div className="flex-1 max-w-[550px] overflow-hidden rounded-[4px] shadow-2xl">
            <Chessboard
              options={{
                id: 'chesscom-review-board',
                position: displayedFen,
                boardOrientation: orientation,
                allowDragging: practiceMode && !practiceThinking,
                arrows,
                squareStyles,
                darkSquareStyle: { backgroundColor: '#779556' },
                lightSquareStyle: { backgroundColor: '#ebecd0' },
                squareRenderer: ({ square, children }) => (
                  <div className="relative h-full w-full">
                    {children}
                    {badgeTargetSquare === square && currentAnalysis && (
                      <div className="pointer-events-none absolute -right-1 -top-1 z-20">
                        <MoveBadge classification={currentAnalysis.classification} size="board" />
                      </div>
                    )}
                  </div>
                ),
                onPieceDrop: ({ sourceSquare, targetSquare }) => {
                  if (!practiceMode || !targetSquare) return false;
                  void applyPracticeMove(sourceSquare, targetSquare);
                  return true;
                },
                onSquareClick: ({ square }) => {
                  if (!practiceMode || practiceThinking) return;
                  if (!selectedSquare) setSelectedSquare(square);
                  else if (selectedSquare === square) setSelectedSquare(null);
                  else {
                    void applyPracticeMove(selectedSquare, square).then((ok) => {
                      if (!ok) setSelectedSquare(square);
                    });
                  }
                },
              }}
            />
          </div>
        </div>

        {/* Bottom Player Bar (exact Image 4!) */}
        <div className="flex items-center justify-between pl-8 pr-1">
          <div className="flex items-center gap-2.5">
            <PawnAvatar size={34} />
            <div>
              <div className="flex items-center gap-1.5 text-sm font-bold text-white">
                <span>{bottomPlayer.name}</span>
                <span className="text-xs font-normal text-[#9d9b98]">({bottomPlayer.rating})</span>
                <span className="rounded bg-[#262522] px-1.5 py-0.5 text-[10px] font-bold text-[#81b64c]">
                  {game.structureTag}
                </span>
              </div>
              {game.sfAccuracy !== null && (
                <div className="text-[11px] text-[#9d9b98]">
                  Accuracy: <strong className="text-white">{game.sfAccuracy}%</strong> ·{' '}
                  <span className="text-[#ca3431]">{game.blundersCount}??</span>{' '}
                  <span className="text-[#e58f2a]">{game.mistakesCount}?</span>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 rounded bg-[#262522] px-3 py-1.5 font-mono text-sm font-bold text-white">
            <Clock className="h-3.5 w-3.5 text-[#81b64c]" />
            <span>{formatClock(bottomPlayer.clock)}</span>
          </div>
        </div>
      </div>

      {/* RIGHT: Chess.com Exact Game Review Panel (5/12 — matches Image 4!) */}
      <div className="flex flex-col overflow-hidden rounded-lg bg-[#262522] shadow-xl lg:col-span-5">
        {/* Panel Top Header */}
        <div className="flex items-center justify-between border-b border-[#34322e] bg-[#21201d] px-4 py-3">
          <Link
            href="/games"
            className="rounded p-1 text-[#9d9b98] hover:bg-[#312f2c] hover:text-white"
            title="Back to Games"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>

          <div className="flex items-center gap-2 text-sm font-black text-white">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#81b64c] text-[11px] text-white">
              <Star className="h-3 w-3 fill-white" />
            </span>
            <span>Game Review</span>
          </div>

          <div className="flex items-center gap-1.5">
            <select
              value={depth}
              onChange={(e) => setDepth(Number(e.target.value))}
              disabled={analyzing}
              className="rounded bg-[#312f2c] px-1.5 py-1 text-[10px] font-bold text-[#d6d5d1]"
              title="Stockfish Depth"
            >
              <option value={10}>D10</option>
              <option value={11}>D11</option>
              <option value={13}>D13</option>
            </select>
            <button
              type="button"
              disabled={analyzing}
              onClick={handleRunAnalysis}
              className="rounded bg-[#312f2c] p-1.5 text-[#81b64c] hover:bg-[#3b3935] disabled:opacity-50"
              title="Run Stockfish 19 Analysis"
            >
              {analyzing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Cpu className="h-4 w-4" />
              )}
            </button>
            <a
              href={game.url}
              target="_blank"
              rel="noreferrer"
              className="rounded p-1.5 text-[#9d9b98] hover:bg-[#312f2c] hover:text-white"
              title="Open on Chess.com"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>

        {/* Analysis Progress Bar if analyzing */}
        {analyzing && (
          <div className="border-b border-[#34322e] bg-[#1e1d1a] px-4 py-2">
            <div className="mb-1 flex justify-between text-[11px] font-bold text-[#81b64c]">
              <span>Analyzing with Stockfish 19 (depth {depth})...</span>
              <span>{analyzePct}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#383633]">
              <div
                className="h-full bg-[#81b64c] transition-all"
                style={{ width: `${analyzePct}%` }}
              />
            </div>
          </div>
        )}

        {/* Coach Avatar + Iconic WHITE Speech Bubble (exact Image 4!) */}
        <div className="p-4 pb-3">
          <div className="flex items-start gap-3">
            <CoachAvatar size={56} />

            <div className="relative flex-1 rounded-xl bg-white p-3.5 text-[#262522] shadow-md">
              <span
                className="absolute -left-2 top-5 h-0 w-0 border-y-[7px] border-r-[9px] border-y-transparent border-r-white"
                aria-hidden="true"
              />

              {practiceMode ? (
                <div>
                  <div className="text-[13px] font-extrabold text-[#262522]">
                    Practice mode active!
                  </div>
                  <p className="mt-1 font-mono text-xs text-[#5e5c59]">
                    {practiceHistory.length > 0
                      ? practiceHistory.join(' ')
                      : 'Try finding a stronger continuation from this position.'}
                  </p>
                </div>
              ) : currentAnalysis ? (
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <MoveBadge classification={currentAnalysis.classification} size="sm" />
                      <span className="text-[13px] font-extrabold text-[#262522]">
                        {currentAnalysis.san}{' '}
                        {CHESSCOM_BADGE_META[currentAnalysis.classification].labelEs}
                      </span>
                    </div>
                    <span className="rounded bg-[#ecebe8] px-1.5 py-0.5 font-mono text-xs font-bold text-[#262522]">
                      {formatEval(currentAnalysis.evalAfter, currentAnalysis.mateAfter)}
                    </span>
                  </div>

                  {currentAnalysis.bestMoveSan &&
                  currentAnalysis.bestMoveSan !== currentAnalysis.san &&
                  (currentAnalysis.classification === 'blunder' ||
                    currentAnalysis.classification === 'mistake' ||
                    currentAnalysis.classification === 'inaccuracy') ? (
                    <p className="mt-1.5 text-xs text-[#4b4946]">
                      Mejor jugada:{' '}
                      <strong className="font-mono text-[#45753c]">
                        {currentAnalysis.bestMoveSan}
                      </strong>{' '}
                      <span className="text-[#ca3431]">(-{(currentAnalysis.cpLoss / 100).toFixed(1)})</span>
                      {currentAnalysis.pvUci && (
                        <span className="mt-0.5 block font-mono text-[11px] text-[#73716e]">
                          {pvUciToSan(currentAnalysis.fenBefore, currentAnalysis.pvUci, 5).join(' ')}
                        </span>
                      )}
                    </p>
                  ) : (
                    <p className="mt-1 text-xs text-[#5e5c59]">
                      {currentAnalysis.opponentPrevSan
                        ? `Solid response to ${currentAnalysis.opponentPrevSan}.`
                        : 'Opening theory position.'}
                    </p>
                  )}
                </div>
              ) : (
                <div>
                  <div className="text-[13px] font-extrabold text-[#262522]">
                    {game.analyzedAt
                      ? 'Ready to review this game!'
                      : 'Run Stockfish 19 to start Game Review'}
                  </div>
                  <p className="mt-0.5 text-xs text-[#5e5c59]">
                    {game.analyzedAt
                      ? 'Click Next or use arrow keys (← →) to step through every move.'
                      : 'Click the CPU icon above or the button below to analyze all moves.'}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Exact Image 4 Two Side-by-Side Buttons: [ 💡 Explain ] [ → Next ] */}
          <div className="mt-3 grid grid-cols-2 gap-2.5">
            {!game.analyzedAt ? (
              <button
                type="button"
                disabled={analyzing}
                onClick={handleRunAnalysis}
                className="btn-chess-green col-span-2 flex items-center justify-center gap-2 rounded-md py-2.5 text-sm"
              >
                <Cpu className="h-4 w-4" /> Analyze with Stockfish 19
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={coachLoading}
                  onClick={() => handleExplainWithCoach()}
                  className="btn-chess-dark flex items-center justify-center gap-1.5 rounded-md py-2.5 text-xs"
                >
                  {coachLoading ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Explaining...
                    </>
                  ) : (
                    <>
                      <Lightbulb className="h-4 w-4 text-[#f0c15c]" /> Explain
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPracticeMode(false);
                    setPlyIndex((p) => Math.min(totalPlies, p + 1));
                  }}
                  className="btn-chess-green flex items-center justify-center gap-1.5 rounded-md py-2.5 text-xs"
                >
                  <ArrowRight className="h-4 w-4" /> Next
                </button>
              </>
            )}
          </div>

          {/* AI Coach Extended Explanation Drawer (appears when Explain is clicked!) */}
          {(coachReply || coachError) && (
            <div className="mt-3 rounded-md border border-[#383633] bg-[#1e1d1a] p-3">
              {coachError ? (
                <div className="text-xs text-[#f6cb8b]">
                  <p>{coachError}</p>
                  <button
                    type="button"
                    onClick={() => window.dispatchEvent(new Event('open-coach-settings'))}
                    className="mt-1.5 inline-flex items-center gap-1 font-bold text-[#f0c15c] underline"
                  >
                    <KeyRound className="h-3.5 w-3.5" /> Configure API Key
                  </button>
                </div>
              ) : (
                <div className="max-h-44 space-y-1 overflow-y-auto pr-1">
                  {renderCoachText(coachReply)}
                </div>
              )}

              <div className="mt-2 flex gap-1.5">
                <input
                  type="text"
                  value={coachQuestion}
                  onChange={(e) => setCoachQuestion(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !coachLoading) handleExplainWithCoach(coachQuestion);
                  }}
                  placeholder="Follow-up question..."
                  className="flex-1 rounded border border-[#3d3b37] bg-[#262522] px-2 py-1 text-xs text-white placeholder:text-[#73716e] focus:border-[#81b64c] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={coachLoading || !coachQuestion.trim()}
                  onClick={() => handleExplainWithCoach(coachQuestion)}
                  className="btn-chess-dark rounded px-2 text-[#d6d5d1]"
                >
                  <Send className="h-3 w-3" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Compact 2-Column Move List with Inline Chess.com Circular Badges (exact Image 4!) */}
        <div className="flex-1 overflow-y-auto border-y border-[#34322e] bg-[#21201d] px-2 py-1.5 max-h-[240px]">
          <div className="space-y-0.5 font-mono text-xs">
            {Array.from({ length: Math.ceil(totalPlies / 2) }).map((_, moveRowIdx) => {
              const whitePly = parsedPlies[moveRowIdx * 2];
              const blackPly = parsedPlies[moveRowIdx * 2 + 1];
              const wAnalysis = analyzedMoves[moveRowIdx * 2];
              const bAnalysis = analyzedMoves[moveRowIdx * 2 + 1];

              return (
                <div
                  key={moveRowIdx}
                  className={`grid grid-cols-12 items-center rounded px-1.5 py-0.5 ${
                    moveRowIdx % 2 === 0 ? 'bg-[#262522]/60' : ''
                  }`}
                >
                  <span className="col-span-2 text-[11px] text-[#7c7a76]">
                    {moveRowIdx + 1}.
                  </span>

                  {whitePly && (
                    <button
                      id={`ply-btn-${whitePly.ply}`}
                      type="button"
                      onClick={() => {
                        setPracticeMode(false);
                        setPlyIndex(whitePly.ply);
                      }}
                      className={`col-span-5 flex items-center gap-1.5 rounded px-1.5 py-1 text-left transition ${
                        plyIndex === whitePly.ply && !practiceMode
                          ? 'bg-[#484642] font-bold text-white'
                          : 'text-[#d6d5d1] hover:bg-[#312f2c]'
                      }`}
                    >
                      {wAnalysis && <MoveBadge classification={wAnalysis.classification} size="xs" />}
                      <span>{whitePly.san}</span>
                    </button>
                  )}

                  {blackPly && (
                    <button
                      id={`ply-btn-${blackPly.ply}`}
                      type="button"
                      onClick={() => {
                        setPracticeMode(false);
                        setPlyIndex(blackPly.ply);
                      }}
                      className={`col-span-5 flex items-center gap-1.5 rounded px-1.5 py-1 text-left transition ${
                        plyIndex === blackPly.ply && !practiceMode
                          ? 'bg-[#484642] font-bold text-white'
                          : 'text-[#d6d5d1] hover:bg-[#312f2c]'
                      }`}
                    >
                      {bAnalysis && <MoveBadge classification={bAnalysis.classification} size="xs" />}
                      <span>{blackPly.san}</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Bicolor Chess.com Evaluation Chart (exact Image 4!) */}
        {evalChartData.length > 0 && (
          <div className="bg-[#1e1d1a] px-3 pt-2 pb-1">
            <div className="h-20 w-full cursor-pointer">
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
                  <ReferenceLine y={0} stroke="#5c5954" />
                  {plyIndex > 0 && (
                    <ReferenceLine x={plyIndex} stroke="#81b64c" strokeWidth={2} />
                  )}
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#262522',
                      borderColor: '#3d3b37',
                      borderRadius: '6px',
                      fontSize: '11px',
                    }}
                    formatter={(value) => [`${Number(value) > 0 ? '+' : ''}${value}`, 'Eval']}
                    labelFormatter={(_l, payload) => payload?.[0]?.payload?.label || ''}
                  />
                  <Area
                    type="monotone"
                    dataKey="eval"
                    stroke="#ffffff"
                    fill="#ffffff"
                    fillOpacity={0.85}
                    baseValue={-8}
                    strokeWidth={1.5}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* Bottom Chess.com Transport Controls Bar (exact Image 4!) */}
        <div className="space-y-2 border-t border-[#34322e] bg-[#262522] p-3">
          <div className="grid grid-cols-5 gap-1.5">
            <button
              type="button"
              disabled={practiceMode}
              onClick={() => setPlyIndex(0)}
              className="btn-chess-dark flex items-center justify-center rounded py-2"
              title="Start"
            >
              <ChevronFirst className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={practiceMode || plyIndex === 0}
              onClick={() => setPlyIndex((p) => Math.max(0, p - 1))}
              className="btn-chess-dark flex items-center justify-center rounded py-2"
              title="Previous (←)"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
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
              className="btn-chess-dark flex items-center justify-center rounded py-2 text-[#81b64c]"
              title="Replay / Practice this position vs Stockfish"
            >
              <Play className="h-4 w-4 fill-current" />
            </button>
            <button
              type="button"
              disabled={practiceMode || plyIndex >= totalPlies}
              onClick={() => setPlyIndex((p) => Math.min(totalPlies, p + 1))}
              className="btn-chess-dark flex items-center justify-center rounded py-2"
              title="Next (→)"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={practiceMode}
              onClick={() => setPlyIndex(totalPlies)}
              className="btn-chess-dark flex items-center justify-center rounded py-2"
              title="End"
            >
              <ChevronLast className="h-4 w-4" />
            </button>
          </div>

          <div className="flex items-center justify-center gap-5 pt-0.5 text-xs font-bold text-[#9d9b98]">
            {analyzedMoves.length > 0 && (
              <button
                type="button"
                onClick={jumpToNextBlunder}
                className="flex items-center gap-1 hover:text-[#e58f2a]"
              >
                <AlertTriangle className="h-3.5 w-3.5 text-[#e58f2a]" /> Next Error
              </button>
            )}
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
              className="flex items-center gap-1 hover:text-[#81b64c]"
            >
              <Swords className="h-3.5 w-3.5 text-[#81b64c]" /> Practice Position
            </button>
            <button
              type="button"
              onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
              className="flex items-center gap-1 hover:text-white"
            >
              <FlipVertical2 className="h-3.5 w-3.5" /> Flip
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

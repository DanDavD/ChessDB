'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  FlaskConical,
  FlipVertical2,
  Lightbulb,
  Loader2,
  MessageSquare,
  Pause,
  Play,
  RotateCcw,
  Star,
  Swords,
  Undo2,
  X,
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
import { InteractiveCoachChat } from '@/components/InteractiveCoachChat';
import { analyzeGameWithStockfish, getStockfishEngine } from '@/lib/stockfish-client';
import { extractClockSecondsFromPgn, formatEval, pvUciToSan, uciToSan } from '@/lib/chess-utils';
import { playSoundForMove } from '@/lib/chess-sounds';
import { useLiveEval } from '@/lib/use-live-eval';
import type { GameMoveRecord, GameRecord } from '@/lib/types';
import type { VerifiedCoachDemo, WhatIfLineContext } from '@/lib/coach-chat';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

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
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);

  // Interactive Coach Levy Visual Board Demo state
  const [activeDemo, setActiveDemo] = useState<VerifiedCoachDemo | null>(null);
  const [demoStepIdx, setDemoStepIdx] = useState(0); // 0 = startFen, 1..steps.length = after step N
  const [demoAutoPlaying, setDemoAutoPlaying] = useState(false);
  const [boardResetKey, setBoardResetKey] = useState(1);
  const [explainTrigger, setExplainTrigger] = useState(0);

  // Right-panel mode tabs (Review vs full-height Coach Chat Studio)
  const [rightTab, setRightTab] = useState<'review' | 'chat'>('review');

  // Free What-If Sandbox Mode state
  const [sandboxMode, setSandboxMode] = useState(false);
  const [sandboxStartFen, setSandboxStartFen] = useState('');
  const [sandboxFen, setSandboxFen] = useState('');
  const [sandboxMovesSan, setSandboxMovesSan] = useState<string[]>([]);
  const [sandboxFenStack, setSandboxFenStack] = useState<string[]>([]);
  const [sandboxLastMove, setSandboxLastMove] = useState<{ from: string; to: string } | null>(null);
  const [sandboxWhatIf, setSandboxWhatIf] = useState<WhatIfLineContext | null>(null);
  const [sandboxEvalLoading, setSandboxEvalLoading] = useState(false);
  const sandboxEvalSeqRef = useRef(0);
  const [whatIfAskTrigger, setWhatIfAskTrigger] = useState(0);

  const loadGame = useCallback(async () => {
    try {
      const res = await fetch(`/api/games/${encodeURIComponent(gameId)}`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'No se pudo cargar la partida');
      } else {
        setError('');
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
    let active = true;
    fetch(`/api/games/${encodeURIComponent(gameId)}`, { cache: 'no-store' })
      .then(async (res) => {
        const data = await res.json();
        if (!active) return;
        if (!res.ok) {
          setError(data.error || 'No se pudo cargar la partida');
        } else {
          setError('');
          setGame(data.game);
          setAnalyzedMoves(data.moves || []);
          setOrientation(data.game.userColor || 'white');
        }
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Error de red');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [gameId]);

  const gamePgn = game?.pgn ?? '';
  const parsedPlies = useMemo<ParsedPly[]>(() => {
    if (!gamePgn) return [];
    try {
      const chess = new Chess();
      chess.loadPgn(gamePgn);
      const history = chess.history({ verbose: true });
      const clocks = extractClockSecondsFromPgn(gamePgn);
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
  }, [gamePgn]);

  const hasOverlayRef = useRef(false);
  useEffect(() => {
    hasOverlayRef.current = Boolean(activeDemo || sandboxMode || practiceMode);
  }, [activeDemo, sandboxMode, practiceMode]);

  const stepToPly = useCallback((nextPly: number | ((prev: number) => number)) => {
    const exitingOverlay = hasOverlayRef.current;
    setActiveDemo(null);
    setDemoAutoPlaying(false);
    sandboxEvalSeqRef.current += 1;
    setSandboxMode(false);
    setSandboxWhatIf(null);
    setSandboxEvalLoading(false);
    setSandboxMovesSan([]);
    setSandboxFenStack([]);
    setSandboxLastMove(null);
    setSelectedSquare(null);
    setPracticeMode(false);
    if (exitingOverlay) {
      setBoardResetKey((k) => k + 1);
    }
    setPlyIndex(nextPly);
  }, []);

  // Play move sound and auto-scroll active move into view when stepping in main game
  useEffect(() => {
    if (plyIndex > 0) {
      const p = parsedPlies[plyIndex - 1];
      if (p) playSoundForMove({ san: p.san });
      const el = document.getElementById(`ply-btn-${plyIndex}`);
      el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [plyIndex, parsedPlies]);

  // Auto-play Coach Levy board demo step by step with wooden chess sounds
  useEffect(() => {
    if (!demoAutoPlaying || !activeDemo || demoStepIdx >= activeDemo.steps.length) return;
    const timer = setTimeout(() => {
      const nextStep = activeDemo.steps[demoStepIdx];
      if (nextStep) playSoundForMove({ san: nextStep.san });
      const nextIdx = demoStepIdx + 1;
      setDemoStepIdx(nextIdx);
      if (nextIdx >= activeDemo.steps.length) {
        setDemoAutoPlaying(false);
      }
    }, 1050);
    return () => clearTimeout(timer);
  }, [demoAutoPlaying, activeDemo, demoStepIdx]);

  const totalPlies = parsedPlies.length;

  useEffect(() => {
    if (practiceMode || sandboxMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowLeft') stepToPly((p) => Math.max(0, p - 1));
      else if (e.key === 'ArrowRight') stepToPly((p) => Math.min(totalPlies, p + 1));
      else if (e.key === 'ArrowUp') stepToPly(0);
      else if (e.key === 'ArrowDown') stepToPly(totalPlies);
      else if (e.key.toLowerCase() === 'f') {
        setOrientation((o) => (o === 'white' ? 'black' : 'white'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [totalPlies, practiceMode, sandboxMode, stepToPly]);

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

  const currentDemoStep =
    activeDemo && demoStepIdx > 0 ? activeDemo.steps[demoStepIdx - 1] || null : null;

  const displayedFen = activeDemo
    ? currentDemoStep
      ? currentDemoStep.fen
      : activeDemo.startFen
    : sandboxMode
      ? sandboxFen
      : practiceMode
        ? practiceFen
        : currentPly
          ? currentPly.fenAfter
          : START_FEN;

  const liveDynamicEval = useLiveEval(
    displayedFen,
    Boolean(activeDemo) || (practiceMode && !practiceThinking) || sandboxMode,
    9
  );

  const displayedEvalCp =
    activeDemo || practiceMode || sandboxMode
      ? liveDynamicEval.cp
      : currentAnalysis
        ? currentAnalysis.evalAfter
        : 0;
  const displayedEvalMate =
    activeDemo || practiceMode || sandboxMode
      ? liveDynamicEval.mate
      : currentAnalysis
        ? currentAnalysis.mateAfter
        : null;

  // Destination square for floating Chess.com move badge
  const badgeTargetSquare =
    !activeDemo && !practiceMode && !sandboxMode && currentAnalysis && currentAnalysis.uci.length >= 4
      ? currentAnalysis.uci.slice(2, 4)
      : null;

  const arrows = useMemo(() => {
    if (activeDemo) {
      const list: { startSquare: string; endSquare: string; color: string }[] = [];
      if (currentDemoStep && currentDemoStep.uci.length >= 4) {
        list.push({
          startSquare: currentDemoStep.uci.slice(0, 2),
          endSquare: currentDemoStep.uci.slice(2, 4),
          color:
            activeDemo.kind === 'warning'
              ? 'rgba(202, 52, 49, 0.88)'
              : 'rgba(129, 182, 76, 0.9)',
        });
      }
      // Show Coach Levy's strategic plan arrows on start or final step
      if (demoStepIdx === 0 || demoStepIdx === activeDemo.steps.length) {
        for (const a of activeDemo.finalArrows) {
          if (!list.some((x) => x.startSquare === a.startSquare && x.endSquare === a.endSquare)) {
            list.push(a);
          }
        }
      }
      return list;
    }
    if (practiceMode || sandboxMode || !currentAnalysis) return [];
    const list: { startSquare: string; endSquare: string; color: string }[] = [];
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
  }, [activeDemo, currentDemoStep, demoStepIdx, practiceMode, sandboxMode, currentAnalysis]);

  const squareStyles = useMemo(() => {
    const styles: Record<string, React.CSSProperties> = {};
    if (activeDemo && currentDemoStep && currentDemoStep.uci.length >= 4) {
      styles[currentDemoStep.uci.slice(0, 2)] = {
        backgroundColor:
          activeDemo.kind === 'warning' ? 'rgba(202, 52, 49, 0.35)' : 'rgba(129, 182, 76, 0.35)',
      };
      styles[currentDemoStep.uci.slice(2, 4)] = {
        backgroundColor:
          activeDemo.kind === 'warning' ? 'rgba(202, 52, 49, 0.55)' : 'rgba(129, 182, 76, 0.55)',
      };
      return styles;
    }
    if (sandboxMode) {
      if (sandboxLastMove) {
        styles[sandboxLastMove.from] = { backgroundColor: 'rgba(58, 166, 255, 0.35)' };
        styles[sandboxLastMove.to] = { backgroundColor: 'rgba(58, 166, 255, 0.55)' };
      }
      if (selectedSquare) {
        styles[selectedSquare] = { backgroundColor: 'rgba(129, 182, 76, 0.55)' };
      }
      return styles;
    }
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
  }, [
    activeDemo,
    currentDemoStep,
    sandboxMode,
    sandboxLastMove,
    practiceMode,
    currentPly,
    currentAnalysis,
    selectedSquare,
  ]);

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
    if (next) stepToPly(next.ply);
    else {
      const first = analyzedMoves.find(
        (m) =>
          m.isUserMove && (m.classification === 'blunder' || m.classification === 'mistake')
      );
      if (first) stepToPly(first.ply);
    }
  }

  const launchCoachDemo = useCallback((demo: VerifiedCoachDemo) => {
    setPracticeMode(false);
    setActiveDemo(demo);
    setDemoStepIdx(0);
    setBoardResetKey((k) => k + 1);
    setDemoAutoPlaying(demo.steps.length > 0);
  }, []);

  /** Instant zero-API-key visual playback of Stockfish's recommended PV line! */
  function launchStockfishPvDemo() {
    if (!currentAnalysis || !currentAnalysis.pvUci) return;
    const c = new Chess(currentAnalysis.fenBefore);
    const ucis = currentAnalysis.pvUci.trim().split(/\s+/).slice(0, 6);
    const steps: VerifiedCoachDemo['steps'] = [];
    for (const uci of ucis) {
      if (uci.length < 4) break;
      try {
        const m = c.move({
          from: uci.slice(0, 2),
          to: uci.slice(2, 4),
          promotion: uci.length > 4 ? uci[4] : undefined,
        });
        if (!m) break;
        steps.push({
          ply: steps.length + 1,
          san: m.san,
          uci,
          fen: c.fen(),
          note:
            steps.length === 0
              ? `Instead of ${currentAnalysis.san}, ${m.san} was the best move here!`
              : `Engine continuation: ${m.san}`,
        });
      } catch {
        break;
      }
    }
    if (steps.length === 0) return;
    launchCoachDemo({
      id: `pv-${currentAnalysis.ply}-${Date.now()}`,
      title: `Best Line: ${steps.map((s) => s.san).join(' ')}`,
      kind: 'plan',
      startFen: currentAnalysis.fenBefore,
      orientation,
      steps,
      finalArrows:
        currentAnalysis.bestMoveUci && currentAnalysis.bestMoveUci.length >= 4
          ? [
              {
                startSquare: currentAnalysis.bestMoveUci.slice(0, 2),
                endSquare: currentAnalysis.bestMoveUci.slice(2, 4),
                color: 'rgba(129, 182, 76, 0.92)',
              },
            ]
          : [],
    });
  }

  function exitSandbox(resetBoard = false) {
    sandboxEvalSeqRef.current += 1;
    setSandboxMode(false);
    setSandboxWhatIf(null);
    setSandboxEvalLoading(false);
    setSandboxMovesSan([]);
    setSandboxFenStack([]);
    setSandboxLastMove(null);
    setSelectedSquare(null);
    if (resetBoard) {
      setBoardResetKey((k) => k + 1);
    }
  }

  async function evaluateSandboxLine(startFen: string, movesSan: string[], currentFen: string) {
    const seq = ++sandboxEvalSeqRef.current;
    if (movesSan.length === 0) {
      setSandboxWhatIf(null);
      setSandboxEvalLoading(false);
      return;
    }

    setSandboxEvalLoading(true);
    setSandboxWhatIf({
      startFen,
      movesSan,
      currentFen,
      sfEvalFormatted: '...',
      sfBestReplySan: null,
      sfPvSan: [],
    });

    try {
      const ev = await getStockfishEngine().evaluate(currentFen, 10);
      if (seq !== sandboxEvalSeqRef.current) return;
      const sfEvalFormatted = formatEval(ev.cp, ev.mate);
      const sfBestReplySan = ev.bestMove ? uciToSan(currentFen, ev.bestMove) : null;
      const sfPvSan = ev.pv ? pvUciToSan(currentFen, ev.pv, 5) : [];
      setSandboxWhatIf({
        startFen,
        movesSan,
        currentFen,
        sfEvalFormatted,
        sfBestReplySan,
        sfPvSan,
      });
    } catch {
      if (seq !== sandboxEvalSeqRef.current) return;
      setSandboxWhatIf({
        startFen,
        movesSan,
        currentFen,
        sfEvalFormatted: 'N/A',
        sfBestReplySan: null,
        sfPvSan: [],
      });
    } finally {
      if (seq === sandboxEvalSeqRef.current) {
        setSandboxEvalLoading(false);
      }
    }
  }

  function enterSandbox(beforeCurrentMove = false) {
    const targetFen =
      beforeCurrentMove && currentPly
        ? currentPly.fenBefore
        : currentPly
          ? currentPly.fenAfter
          : START_FEN;

    sandboxEvalSeqRef.current += 1;
    setPracticeMode(false);
    setActiveDemo(null);
    setDemoAutoPlaying(false);
    setSandboxMode(true);
    setSandboxStartFen(targetFen);
    setSandboxFen(targetFen);
    setSandboxMovesSan([]);
    setSandboxFenStack([targetFen]);
    setSandboxLastMove(null);
    setSandboxWhatIf(null);
    setSandboxEvalLoading(false);
    setSelectedSquare(null);
    setBoardResetKey((k) => k + 1);
  }

  function applySandboxMove(from: string, to: string): boolean {
    if (!sandboxMode) return false;
    try {
      const chess = new Chess(sandboxFen);
      const move = chess.move({ from, to, promotion: 'q' });
      if (!move) return false;
      playSoundForMove(move);
      const nextFen = chess.fen();
      const nextMoves = [...sandboxMovesSan, move.san];
      const nextStack = [...sandboxFenStack, nextFen];
      setSandboxFen(nextFen);
      setSandboxMovesSan(nextMoves);
      setSandboxFenStack(nextStack);
      setSandboxLastMove({ from: move.from, to: move.to });
      setSelectedSquare(null);
      void evaluateSandboxLine(sandboxStartFen, nextMoves, nextFen);
      return true;
    } catch {
      return false;
    }
  }

  function undoSandboxMove() {
    if (!sandboxMode || sandboxFenStack.length <= 1) return;
    const nextStack = sandboxFenStack.slice(0, -1);
    const nextMoves = sandboxMovesSan.slice(0, -1);
    const prevFen = nextStack[nextStack.length - 1];
    setSandboxFenStack(nextStack);
    setSandboxMovesSan(nextMoves);
    setSandboxFen(prevFen);
    setSandboxLastMove(null);
    setSelectedSquare(null);
    void evaluateSandboxLine(sandboxStartFen, nextMoves, prevFen);
  }

  function resetSandbox(toBeforeMove = false) {
    const targetFen = toBeforeMove && currentPly ? currentPly.fenBefore : sandboxStartFen;
    if (!targetFen) return;
    sandboxEvalSeqRef.current += 1;
    setSandboxStartFen(targetFen);
    setSandboxFen(targetFen);
    setSandboxMovesSan([]);
    setSandboxFenStack([targetFen]);
    setSandboxLastMove(null);
    setSandboxWhatIf(null);
    setSandboxEvalLoading(false);
    setSelectedSquare(null);
    setBoardResetKey((k) => k + 1);
  }

  function startPracticeFromHere(beforeCurrentMove = false) {
    const targetFen =
      beforeCurrentMove && currentPly
        ? currentPly.fenBefore
        : currentPly
          ? currentPly.fenAfter
          : START_FEN;
    exitSandbox(false);
    setActiveDemo(null);
    setDemoAutoPlaying(false);
    setPracticeStartFen(targetFen);
    setPracticeFen(targetFen);
    setPracticeHistory([]);
    setPracticeMode(true);
    setBoardResetKey((k) => k + 1);
    setSelectedSquare(null);
  }

  async function applyPracticeMove(from: string, to: string): Promise<boolean> {
    if (!practiceMode || practiceThinking) return false;
    try {
      const chess = new Chess(practiceFen);
      const move = chess.move({ from, to, promotion: 'q' });
      if (!move) return false;

      playSoundForMove(move);
      const afterUserFen = chess.fen();
      setPracticeFen(afterUserFen);
      setPracticeHistory((prev) => [...prev, move.san]);
      setSelectedSquare(null);

      if (chess.isGameOver()) return true;

      setPracticeThinking(true);
      const ev = await getStockfishEngine().evaluate(afterUserFen, 11);

      if (ev.bestMove && ev.bestMove.length >= 4) {
        const replyChess = new Chess(afterUserFen);
        const reply = replyChess.move({
          from: ev.bestMove.slice(0, 2),
          to: ev.bestMove.slice(2, 4),
          promotion: ev.bestMove.length > 4 ? ev.bestMove[4] : 'q',
        });
        if (reply) {
          playSoundForMove(reply);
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

  const fullGameSummary = useMemo(() => {
    if (!game) return '';
    const whiteName = game.userColor === 'white' ? game.username : game.opponentUsername;
    const whiteRating = game.userColor === 'white' ? game.userRating : game.opponentRating;
    const blackName = game.userColor === 'black' ? game.username : game.opponentUsername;
    const blackRating = game.userColor === 'black' ? game.userRating : game.opponentRating;

    const lines: string[] = [
      `Players: White ${whiteName} (${whiteRating}) vs Black ${blackName} (${blackRating})`,
      `Student Color: ${game.userColor} | Result: ${game.result} | Opening: ${game.openingName} (${game.structureTag})`,
    ];

    if (game.sfAccuracy !== null) {
      lines.push(
        `Accuracy: ${game.sfAccuracy}% | Blunders: ${game.blundersCount} | Mistakes: ${game.mistakesCount}`
      );
    }

    const criticalMoments = analyzedMoves
      .filter(
        (m) =>
          m.isUserMove &&
          (m.classification === 'blunder' || m.classification === 'mistake')
      )
      .sort((a, b) => b.cpLoss - a.cpLoss)
      .slice(0, 6);

    if (criticalMoments.length > 0) {
      const formatted = criticalMoments.map((m) => {
        const moveLabel = `${m.moveNumber}${m.color === 'w' ? '.' : '...'}${m.san}`;
        const bestPart = m.bestMoveSan ? `, best ${m.bestMoveSan}` : '';
        const lossPart = `-${(m.cpLoss / 100).toFixed(1)}`;
        return `Move ${moveLabel} (${m.classification}${bestPart}, ${lossPart})`;
      });
      lines.push(`Critical User Mistakes/Blunders: ${formatted.join('; ')}`);
    }

    const movesToCurrent = parsedPlies.slice(0, Math.max(plyIndex, 0));
    if (movesToCurrent.length > 0) {
      const pgnTokens: string[] = [];
      for (const p of movesToCurrent) {
        if (p.color === 'w') {
          pgnTokens.push(`${p.moveNumber}. ${p.san}`);
        } else {
          pgnTokens.push(p.san);
        }
      }
      lines.push(`Game Moves Up To Current Ply (${plyIndex}/${parsedPlies.length}): ${pgnTokens.join(' ')}`);
    } else {
      lines.push('Game Moves Up To Current Ply: Start of game (ply 0)');
    }

    return lines.join('\n');
  }, [game, analyzedMoves, parsedPlies, plyIndex]);

  const coachContext = useMemo(() => {
    if (!game) return {};
    const m = currentAnalysis || analyzedMoves[plyIndex] || null;
    const baseGameFen = m?.fenBefore ?? (currentPly ? currentPly.fenAfter : START_FEN);
    return {
      username: game.username,
      openingName: game.openingName,
      structureTag: game.structureTag,
      userColor: game.userColor,
      moveNumber: m?.moveNumber ?? currentPly?.moveNumber ?? 1,
      phase: m?.phase ?? 'opening',
      fen: baseGameFen,
      opponentPrevSan: m?.opponentPrevSan ?? null,
      playedSan: m?.san ?? currentPly?.san ?? null,
      classification: m?.classification ?? 'unclassified',
      cpLoss: m?.cpLoss ?? 0,
      bestMoveSan: m?.bestMoveSan ?? null,
      pvSan: m?.fenBefore && m?.pvUci ? pvUciToSan(m.fenBefore, m.pvUci, 6) : [],
      evalBeforeFormatted: m ? formatEval(m.evalBefore, m.mateBefore) : '0.0',
      evalAfterFormatted: m ? formatEval(m.evalAfter, m.mateAfter) : '0.0',
      fullGameSummary,
      whatIfLine: sandboxMode ? sandboxWhatIf : null,
    };
  }, [
    game,
    currentAnalysis,
    analyzedMoves,
    plyIndex,
    currentPly,
    fullGameSummary,
    sandboxMode,
    sandboxWhatIf,
  ]);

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

        {/* Coach Levy Visual Demo Takeover Banner */}
        {activeDemo && (
          <div
            className={`ml-8 space-y-1.5 rounded-md px-3 py-2 text-xs text-white ring-1 ${
              activeDemo.kind === 'warning'
                ? 'bg-[#422222] ring-[#ca3431]/60'
                : 'bg-[#263829] ring-[#81b64c]/60'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold">
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-black uppercase ${
                    activeDemo.kind === 'warning' ? 'bg-[#ca3431]' : 'bg-[#81b64c]'
                  }`}
                >
                  {activeDemo.kind === 'warning' ? 'Counter-example' : 'Coach Demo'}
                </span>
                <span className="truncate max-w-[230px]">{activeDemo.title}</span>
                <span className="font-mono text-[11px] text-[#c3c2be]">
                  ({demoStepIdx}/{activeDemo.steps.length})
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={demoStepIdx === 0}
                  onClick={() => {
                    setDemoAutoPlaying(false);
                    setDemoStepIdx((s) => Math.max(0, s - 1));
                  }}
                  className="btn-chess-dark rounded px-2 py-1"
                  title="Previous demo move"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (demoStepIdx >= activeDemo.steps.length) {
                      setDemoStepIdx(0);
                      setDemoAutoPlaying(true);
                    } else {
                      setDemoAutoPlaying((p) => !p);
                    }
                  }}
                  className="btn-chess-green flex items-center gap-1 rounded px-2.5 py-1 text-[11px]"
                >
                  {demoAutoPlaying ? (
                    <>
                      <Pause className="h-3 w-3" /> Pause
                    </>
                  ) : (
                    <>
                      <Play className="h-3 w-3 fill-current" /> Play
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={demoStepIdx >= activeDemo.steps.length}
                  onClick={() => {
                    setDemoAutoPlaying(false);
                    const nextStep = activeDemo.steps[demoStepIdx];
                    if (nextStep) playSoundForMove({ san: nextStep.san });
                    setDemoStepIdx((s) => Math.min(activeDemo.steps.length, s + 1));
                  }}
                  className="btn-chess-dark rounded px-2 py-1"
                  title="Next demo move"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveDemo(null);
                    setDemoAutoPlaying(false);
                    setBoardResetKey((k) => k + 1);
                  }}
                  className="rounded bg-[#312f2c] p-1 text-[#d6d5d1] hover:text-white"
                  title="Back to Game"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            {currentDemoStep && (
              <div className="text-[11px] leading-snug text-[#e2e1de]">
                <strong className="font-mono text-white">{currentDemoStep.san}:</strong>{' '}
                {currentDemoStep.note}
              </div>
            )}
          </div>
        )}

        {/* What-If Sandbox Banner */}
        {sandboxMode && !activeDemo && (
          <div className="ml-8 flex flex-wrap items-center justify-between gap-2 rounded-md bg-[#222d38] px-3 py-2 text-xs text-white ring-1 ring-[#3aa6ff]/50">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span className="inline-flex items-center gap-1 rounded bg-[#3aa6ff]/25 px-1.5 py-0.5 text-[10px] font-black uppercase text-[#7ec2e3]">
                <FlaskConical className="h-3 w-3" /> What-If Sandbox
              </span>
              {sandboxMovesSan.length > 0 ? (
                <span className="truncate font-mono text-xs font-bold text-white max-w-[210px]">
                  {sandboxMovesSan.join(' ')}
                </span>
              ) : (
                <span className="text-[11px] text-[#c3c2be]">
                  Drag pieces for either side to test an idea
                </span>
              )}
              <span className="rounded bg-[#1e1d1a] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#d6d5d1]">
                {sandboxEvalLoading
                  ? 'Evaluating...'
                  : formatEval(displayedEvalCp, displayedEvalMate)}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {currentPly && sandboxStartFen !== currentPly.fenBefore && (
                <button
                  type="button"
                  onClick={() => resetSandbox(true)}
                  className="btn-chess-dark rounded px-2 py-1 text-[11px]"
                  title="Reset sandbox to before the played move"
                >
                  Before Move
                </button>
              )}
              <button
                type="button"
                disabled={sandboxMovesSan.length === 0}
                onClick={undoSandboxMove}
                className="btn-chess-dark flex items-center gap-1 rounded px-2 py-1 text-[11px] disabled:opacity-40"
                title="Undo sandbox move"
              >
                <Undo2 className="h-3 w-3" /> Undo
              </button>
              <button
                type="button"
                disabled={sandboxMovesSan.length === 0}
                onClick={() => resetSandbox(false)}
                className="btn-chess-dark flex items-center gap-1 rounded px-2 py-1 text-[11px] disabled:opacity-40"
                title="Reset sandbox to start position"
              >
                <RotateCcw className="h-3 w-3" /> Reset
              </button>
              <button
                type="button"
                disabled={sandboxEvalLoading}
                onClick={() => {
                  setRightTab('chat');
                  setWhatIfAskTrigger((n) => n + 1);
                }}
                className="btn-chess-green flex items-center gap-1 rounded px-2.5 py-1 text-[11px] disabled:opacity-40"
              >
                <MessageSquare className="h-3 w-3" /> Ask Coach
              </button>
              <button
                type="button"
                onClick={() => exitSandbox(true)}
                className="rounded bg-[#312f2c] p-1 text-[#d6d5d1] hover:text-white"
                title="Back to Game"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Practice Banner if active */}
        {practiceMode && !activeDemo && (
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
                onClick={() => {
                  setPracticeMode(false);
                  setSelectedSquare(null);
                  setBoardResetKey((k) => k + 1);
                }}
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
              key={boardResetKey}
              options={{
                id: `chesscom-review-board-${boardResetKey}`,
                position: displayedFen,
                boardOrientation: orientation,
                allowDragging: (sandboxMode || (practiceMode && !practiceThinking)) && !activeDemo,
                animationDurationInMs: 170,
                arrows,
                squareStyles,
                darkSquareStyle: { backgroundColor: '#779556' },
                lightSquareStyle: { backgroundColor: '#ebecd0' },
                squareRenderer: ({ piece, square, children }) => (
                  <div className="relative h-full w-full">
                    {children}
                    {piece && badgeTargetSquare === square && currentAnalysis && (
                      <div className="pointer-events-none absolute -right-1 -top-1 z-20">
                        <MoveBadge classification={currentAnalysis.classification} size="board" />
                      </div>
                    )}
                  </div>
                ),
                onPieceDrop: ({ sourceSquare, targetSquare }) => {
                  if (!targetSquare || activeDemo) return false;
                  if (sandboxMode) {
                    return applySandboxMove(sourceSquare, targetSquare);
                  }
                  if (!practiceMode) return false;
                  void applyPracticeMove(sourceSquare, targetSquare);
                  return true;
                },
                onSquareClick: ({ square }) => {
                  if (activeDemo) return;
                  if (sandboxMode) {
                    if (!selectedSquare) setSelectedSquare(square);
                    else if (selectedSquare === square) setSelectedSquare(null);
                    else if (!applySandboxMove(selectedSquare, square)) {
                      setSelectedSquare(square);
                    }
                    return;
                  }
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

        {/* Right-Panel Mode Tabs: Review vs Coach Chat */}
        <div className="grid grid-cols-2 border-b border-[#34322e] bg-[#21201d]">
          <button
            type="button"
            onClick={() => setRightTab('review')}
            className={`relative flex items-center justify-center gap-1.5 py-2.5 text-xs font-bold transition ${
              rightTab === 'review' ? 'text-white' : 'text-[#9d9b98] hover:text-white'
            }`}
          >
            <Star className="h-3.5 w-3.5 text-[#81b64c]" />
            <span>Review</span>
            {rightTab === 'review' && (
              <span className="absolute inset-x-0 bottom-0 h-[3px] bg-[#81b64c]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setRightTab('chat')}
            className={`relative flex items-center justify-center gap-1.5 py-2.5 text-xs font-bold transition ${
              rightTab === 'chat' ? 'text-white' : 'text-[#9d9b98] hover:text-white'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5 text-[#81b64c]" />
            <span>Coach Chat</span>
            {sandboxMode && (
              <span className="rounded bg-[#3aa6ff]/25 px-1.5 py-0.5 text-[9px] font-black uppercase text-[#7ec2e3]">
                What-If
              </span>
            )}
            {rightTab === 'chat' && (
              <span className="absolute inset-x-0 bottom-0 h-[3px] bg-[#81b64c]" />
            )}
          </button>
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

        {/* Slim Current-Move + Eval Summary Bar in Coach Chat Studio Mode */}
        {rightTab === 'chat' && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#34322e] bg-[#1e1d1a] px-3 py-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              {currentAnalysis && !sandboxMode && (
                <MoveBadge classification={currentAnalysis.classification} size="xs" />
              )}
              <span className="truncate font-bold text-white">
                {sandboxMode
                  ? 'What-If Sandbox'
                  : currentPly
                    ? `${currentPly.moveNumber}${currentPly.color === 'w' ? '.' : '...'} ${currentPly.san}`
                    : 'Start Position'}
              </span>
              <span className="rounded bg-[#312f2c] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#d6d5d1]">
                {formatEval(displayedEvalCp, displayedEvalMate)}
              </span>
              {currentAnalysis?.bestMoveSan &&
                currentAnalysis.bestMoveSan !== currentAnalysis.san &&
                !sandboxMode && (
                  <span className="hidden sm:inline text-[11px] text-[#9d9b98]">
                    Best:{' '}
                    <strong className="font-mono text-[#81b64c]">
                      {currentAnalysis.bestMoveSan}
                    </strong>
                  </span>
                )}
            </div>

            <button
              type="button"
              onClick={() => (sandboxMode ? exitSandbox(true) : enterSandbox(false))}
              className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] font-bold transition ${
                sandboxMode
                  ? 'bg-[#3aa6ff]/25 text-[#7ec2e3] hover:bg-[#3aa6ff]/35'
                  : 'bg-[#312f2c] text-[#d6d5d1] hover:bg-[#3a3834] hover:text-white'
              }`}
            >
              <FlaskConical className="h-3 w-3 text-[#7ec2e3]" />
              <span>{sandboxMode ? 'Exit Sandbox' : 'Test Idea'}</span>
            </button>
          </div>
        )}

        {/* Review Tab Top Section: Coach Speech Bubble + Explain Visually / Next */}
        {rightTab === 'review' && (
          <div className="p-4 pb-3">
            <div className="flex items-start gap-3">
              <CoachAvatar size={56} />

              <div className="relative flex-1 rounded-xl bg-white p-3.5 text-[#262522] shadow-md">
                <span
                  className="absolute -left-2 top-5 h-0 w-0 border-y-[7px] border-r-[9px] border-y-transparent border-r-white"
                  aria-hidden="true"
                />

                {activeDemo ? (
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-extrabold text-[#262522]">
                        {currentDemoStep
                          ? `Step ${demoStepIdx}/${activeDemo.steps.length}: ${currentDemoStep.san}`
                          : activeDemo.title}
                      </span>
                      <span className="rounded bg-[#ecebe8] px-1.5 py-0.5 font-mono text-xs font-bold text-[#262522]">
                        {formatEval(displayedEvalCp, displayedEvalMate)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-snug text-[#4b4946]">
                      {currentDemoStep
                        ? currentDemoStep.note
                        : 'Hit Play or Next above the board to walk through this idea move by move!'}
                    </p>
                  </div>
                ) : sandboxMode ? (
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-extrabold text-[#262522]">
                        What-If Sandbox Active
                      </span>
                      <span className="rounded bg-[#ecebe8] px-1.5 py-0.5 font-mono text-xs font-bold text-[#262522]">
                        {sandboxEvalLoading
                          ? 'Evaluating...'
                          : formatEval(displayedEvalCp, displayedEvalMate)}
                      </span>
                    </div>
                    <p className="mt-1 font-mono text-xs text-[#5e5c59]">
                      {sandboxMovesSan.length > 0
                        ? sandboxMovesSan.join(' ')
                        : 'Drag pieces for either side to test your idea, then ask Coach Levy.'}
                    </p>
                  </div>
                ) : practiceMode ? (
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
                          {CHESSCOM_BADGE_META[currentAnalysis.classification].labelEn}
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
                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        <p className="text-xs text-[#4b4946]">
                          Best was{' '}
                          <strong className="font-mono text-[#45753c]">
                            {currentAnalysis.bestMoveSan}
                          </strong>{' '}
                          <span className="text-[#ca3431]">
                            (-{(currentAnalysis.cpLoss / 100).toFixed(1)})
                          </span>
                          {currentAnalysis.pvUci && (
                            <span className="mt-0.5 block font-mono text-[11px] text-[#73716e]">
                              {pvUciToSan(currentAnalysis.fenBefore, currentAnalysis.pvUci, 5).join(' ')}
                            </span>
                          )}
                        </p>
                        {currentAnalysis.pvUci && (
                          <button
                            type="button"
                            onClick={launchStockfishPvDemo}
                            className="btn-chess-green flex shrink-0 items-center gap-1 rounded px-2.5 py-1.5 text-[11px]"
                            title="Watch the best line step-by-step on the board"
                          >
                            <Play className="h-3 w-3 fill-current" /> Show Line
                          </button>
                        )}
                      </div>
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
                        ? 'Click Next or use Left/Right arrow keys to step through every move.'
                        : 'Click the CPU icon above or the button below to analyze all moves.'}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Two Side-by-Side Primary Action Buttons: Explain Visually / Next */}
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
                    onClick={() => setExplainTrigger((n) => n + 1)}
                    className="btn-chess-dark flex items-center justify-center gap-1.5 rounded-md py-2.5 text-xs"
                  >
                    <Lightbulb className="h-4 w-4 text-[#f0c15c]" /> Explain Visually
                  </button>

                  <button
                    type="button"
                    onClick={() => stepToPly((p) => Math.min(totalPlies, p + 1))}
                    className="btn-chess-green flex items-center justify-center gap-1.5 rounded-md py-2.5 text-xs"
                  >
                    <ArrowRight className="h-4 w-4" /> Next
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* Persistent Interactive Coach Chat (stays mounted across Review and Coach Chat tabs) */}
        <div
          className={
            rightTab === 'chat'
              ? 'flex flex-1 min-h-0 flex-col p-3'
              : 'px-4 pb-3'
          }
        >
          <InteractiveCoachChat
            threadKey={`game-${game.id}`}
            username={game.username}
            context={coachContext}
            bestMoveSan={currentAnalysis?.bestMoveSan || null}
            activeDemoId={activeDemo?.id || null}
            onSelectDemo={launchCoachDemo}
            autoExplainTrigger={explainTrigger}
            autoAskWhatIfTrigger={whatIfAskTrigger}
            expanded={rightTab === 'chat'}
            onToggleExpand={() => setRightTab((t) => (t === 'chat' ? 'review' : 'chat'))}
            whatIfLine={sandboxMode ? sandboxWhatIf : null}
            whatIfLoading={sandboxEvalLoading}
            onClearWhatIf={() => exitSandbox(true)}
          />
        </div>

        {/* Review Tab Bottom Sections: Move List + Evaluation Chart */}
        {rightTab === 'review' && (
          <>
            {/* Compact 2-Column Move List with Inline Chess.com Circular Badges */}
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
                          onClick={() => stepToPly(whitePly.ply)}
                          className={`col-span-5 flex items-center gap-1.5 rounded px-1.5 py-1 text-left transition ${
                            plyIndex === whitePly.ply && !practiceMode && !sandboxMode
                              ? 'bg-[#484642] font-bold text-white'
                              : 'text-[#d6d5d1] hover:bg-[#312f2c]'
                          }`}
                        >
                          {wAnalysis && (
                            <MoveBadge classification={wAnalysis.classification} size="xs" />
                          )}
                          <span>{whitePly.san}</span>
                        </button>
                      )}

                      {blackPly && (
                        <button
                          id={`ply-btn-${blackPly.ply}`}
                          type="button"
                          onClick={() => stepToPly(blackPly.ply)}
                          className={`col-span-5 flex items-center gap-1.5 rounded px-1.5 py-1 text-left transition ${
                            plyIndex === blackPly.ply && !practiceMode && !sandboxMode
                              ? 'bg-[#484642] font-bold text-white'
                              : 'text-[#d6d5d1] hover:bg-[#312f2c]'
                          }`}
                        >
                          {bAnalysis && (
                            <MoveBadge classification={bAnalysis.classification} size="xs" />
                          )}
                          <span>{blackPly.san}</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Bicolor Chess.com Evaluation Chart */}
            {evalChartData.length > 0 && (
              <div className="bg-[#1e1d1a] px-3 pt-2 pb-1">
                <div className="h-20 w-full cursor-pointer">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={evalChartData}
                      onClick={(state) => {
                        const idx = state?.activeTooltipIndex;
                        if (typeof idx === 'number' && evalChartData[idx]) {
                          stepToPly(evalChartData[idx].ply);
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
          </>
        )}

        {/* Bottom Chess.com Transport Controls Bar */}
        <div className="mt-auto space-y-2 border-t border-[#34322e] bg-[#262522] p-3">
          <div className="grid grid-cols-5 gap-1.5">
            <button
              type="button"
              disabled={practiceMode}
              onClick={() => stepToPly(0)}
              className="btn-chess-dark flex items-center justify-center rounded py-2"
              title="Start"
            >
              <ChevronFirst className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={practiceMode || plyIndex === 0}
              onClick={() => stepToPly((p) => Math.max(0, p - 1))}
              className="btn-chess-dark flex items-center justify-center rounded py-2"
              title="Previous move"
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
              onClick={() => stepToPly((p) => Math.min(totalPlies, p + 1))}
              className="btn-chess-dark flex items-center justify-center rounded py-2"
              title="Next move"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={practiceMode}
              onClick={() => stepToPly(totalPlies)}
              className="btn-chess-dark flex items-center justify-center rounded py-2"
              title="End"
            >
              <ChevronLast className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 pt-0.5 text-xs font-bold text-[#9d9b98]">
            {analyzedMoves.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setPracticeMode(false);
                  exitSandbox(false);
                  jumpToNextBlunder();
                }}
                className="flex items-center gap-1 hover:text-[#e58f2a]"
              >
                <AlertTriangle className="h-3.5 w-3.5 text-[#e58f2a]" /> Next Error
              </button>
            )}
            <button
              type="button"
              onClick={() => (sandboxMode ? exitSandbox(true) : enterSandbox(false))}
              className={`flex items-center gap-1 ${
                sandboxMode ? 'text-[#7ec2e3]' : 'hover:text-[#7ec2e3]'
              }`}
            >
              <FlaskConical className="h-3.5 w-3.5 text-[#7ec2e3]" />{' '}
              {sandboxMode ? 'Exit Sandbox' : 'Test Idea'}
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

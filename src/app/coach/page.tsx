'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { Chessboard } from 'react-chessboard';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Flag,
  Gauge,
  KeyRound,
  Lightbulb,
  Loader2,
  MessageSquare,
  Pause,
  Play,
  RotateCcw,
  Swords,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { EvalBar } from '@/components/EvalBar';
import { CoachAvatar, MoveBadge, PawnAvatar } from '@/components/ChessComUI';
import { renderCoachText } from '@/components/CoachPanel';
import { InteractiveCoachChat } from '@/components/InteractiveCoachChat';
import { classifyMove, cpToWinPercent, formatEval, uciToSan } from '@/lib/chess-utils';
import {
  isLevyVoiceEnabled,
  playSoundForMove,
  setLevyVoiceEnabled,
} from '@/lib/chess-sounds';
import { getLevyLine, speakLevy } from '@/lib/coach-levy';
import { detectOpponentThreats } from '@/lib/threat-detector';
import { useLiveEval } from '@/lib/use-live-eval';
import { loadCoachSettings, loadSavedUsername } from '@/lib/coach-storage';
import { getStockfishEngine } from '@/lib/stockfish-client';
import type { MoveClassification } from '@/lib/types';
import type { VerifiedCoachDemo } from '@/lib/coach-chat';

const START_SETUPS = [
  { id: 'standard', label: 'Standard Game', pgn: '', defaultColor: 'white' as const },
  {
    id: 'kia',
    label: "King's Indian Attack (White)",
    pgn: '1. Nf3 d5 2. g3 Nf6 3. Bg2 e6 4. O-O',
    defaultColor: 'white' as const,
  },
  {
    id: 'kid',
    label: "King's Indian Defense (Black)",
    pgn: '1. d4 Nf6 2. c4 g6 3. Nc3 Bg7 4. e4 d6',
    defaultColor: 'black' as const,
  },
  {
    id: 'pirc',
    label: 'Pirc Defense (Black)',
    pgn: '1. e4 d6 2. d4 Nf6 3. Nc3 g6',
    defaultColor: 'black' as const,
  },
  {
    id: 'reti',
    label: 'Réti Opening (White)',
    pgn: '1. Nf3 d5 2. g3 c5 3. Bg2',
    defaultColor: 'white' as const,
  },
];

interface CoachMoveEntry {
  san: string;
  uci: string;
  classification?: MoveClassification;
}

export default function PlayCoachPage() {
  const [chess] = useState(() => new Chess());
  const [fen, setFen] = useState(chess.fen());
  const [boardResetKey, setBoardResetKey] = useState(1);
  const [userColor, setUserColor] = useState<'white' | 'black'>('black');
  const [setupId, setSetupId] = useState('pirc');
  const [moves, setMoves] = useState<CoachMoveEntry[]>([]);
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [thinking, setThinking] = useState(false);

  // Real-time Adaptive Bot Elo (opponent avg + 200)
  const [opponentAvgElo, setOpponentAvgElo] = useState(1000);
  const [eloOffset, setEloOffset] = useState(200);
  const [opponentBook, setOpponentBook] = useState<Record<string, { uci: string; weight: number }[]>>({});
  const [botModeLabel, setBotModeLabel] = useState('');
  const targetBotElo = Math.max(700, Math.min(2500, Math.round((opponentAvgElo + eloOffset) / 10) * 10));

  // Right-panel mode tab & Interactive Coach Levy visual demo overlay
  const [rightTab, setRightTab] = useState<'practice' | 'chat'>('practice');
  const [activeDemo, setActiveDemo] = useState<VerifiedCoachDemo | null>(null);
  const [demoStepIdx, setDemoStepIdx] = useState(0);
  const [demoAutoPlaying, setDemoAutoPlaying] = useState(false);

  const currentDemoStep =
    activeDemo && demoStepIdx > 0 ? activeDemo.steps[demoStepIdx - 1] || null : null;
  const displayedFen = activeDemo
    ? currentDemoStep
      ? currentDemoStep.fen
      : activeDemo.startFen
    : fen;

  const liveEval = useLiveEval(displayedFen, Boolean(activeDemo) || !thinking, 9);
  const [hintMove, setHintMove] = useState<{ uci: string; san: string } | null>(null);
  const [showThreats, setShowThreats] = useState(false);
  const [voiceOn, setVoiceOn] = useState(false);
  const [bubbles, setBubbles] = useState<string[]>([
    "I'm just a chill guy who can improve your chess game. Pick your opening and let's practice!",
  ]);
  const [activeUser, setActiveUser] = useState('SeriousDaniel');

  const [aiLoading, setAiLoading] = useState(false);
  const [aiReply, setAiReply] = useState('');
  const [aiError, setAiError] = useState('');
  const sessionRef = useRef(0);

  useEffect(() => {
    const saved = loadSavedUsername();
    void Promise.resolve().then(() => {
      setVoiceOn(isLevyVoiceEnabled());
      if (saved) setActiveUser(saved);
      startNewGame('pirc', 'black');
    });

    const param = saved ? `?username=${encodeURIComponent(saved)}` : '';
    fetch(`/api/adaptive-profile${param}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((prof) => {
        if (prof.opponentAvgElo) {
          setOpponentAvgElo(prof.opponentAvgElo);
          const calibrated = Math.max(
            700,
            Math.min(2500, Math.round((prof.opponentAvgElo + 200) / 10) * 10)
          );
          setBubbles([
            `I'm just a chill guy who can improve your chess game. Calibrated to ~${calibrated} Elo (your opponents avg ${prof.opponentAvgElo} + 200)!`,
          ]);
        }
        if (prof.opponentBook) setOpponentBook(prof.opponentBook);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-play Coach Levy visual demo step by step with wooden chess sounds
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

  const launchCoachDemo = useCallback((demo: VerifiedCoachDemo) => {
    setActiveDemo(demo);
    setDemoStepIdx(0);
    setBoardResetKey((k) => k + 1);
    setDemoAutoPlaying(demo.steps.length > 0);
  }, []);

  const closeCoachDemo = useCallback(() => {
    setActiveDemo(null);
    setDemoAutoPlaying(false);
    setBoardResetKey((k) => k + 1);
  }, []);

  async function triggerBotReply(currentFen: string, currentEvalBefore: number, sessionId: number) {
    const c = new Chess(currentFen);
    if (c.isGameOver()) {
      const endLine = c.isCheckmate() ? getLevyLine('gameOverWin') : getLevyLine('gameOverDraw');
      setBubbles((prev) => [endLine, ...prev.slice(0, 1)]);
      speakLevy(endLine);
      return;
    }

    setThinking(true);
    try {
      const botRes = await getStockfishEngine().playHumanMove(
        currentFen,
        targetBotElo,
        opponentBook
      );
      if (sessionId !== sessionRef.current) return;
      setBotModeLabel(
        botRes.fromOpponentBook ? 'Real opponent book move' : `Coach Levy · ~${targetBotElo} Elo`
      );

      // Classify user's move
      const whiteWinBefore = cpToWinPercent(currentEvalBefore, null);
      const whiteWinAfter = cpToWinPercent(botRes.cp, botRes.mate);
      const userWinBefore = userColor === 'white' ? whiteWinBefore : 100 - whiteWinBefore;
      const userWinAfter = userColor === 'white' ? whiteWinAfter : 100 - whiteWinAfter;
      const winLoss = Math.max(0, userWinBefore - userWinAfter);
      const userCpBefore = userColor === 'white' ? currentEvalBefore : -currentEvalBefore;
      const userCpAfter = userColor === 'white' ? botRes.cp : -botRes.cp;
      const cpLoss = Math.max(0, Math.round(userCpBefore - userCpAfter));

      const cls = classifyMove({ isBook: false, isBest: winLoss <= 1.5, winPctLoss: winLoss, cpLoss });
      setMoves((prev) => {
        if (prev.length === 0) return prev;
        const copy = [...prev];
        copy[copy.length - 1] = { ...copy[copy.length - 1], classification: cls };
        return copy;
      });

      const coachComment = getLevyLine(cls);

      if (botRes.uci && botRes.uci.length >= 4 && sessionId === sessionRef.current) {
        try {
          const reply = chess.move({
            from: botRes.uci.slice(0, 2),
            to: botRes.uci.slice(2, 4),
            promotion: botRes.uci.length > 4 ? botRes.uci[4] : 'q',
          });
          if (reply) {
            playSoundForMove(reply);
            setFen(chess.fen());
            setMoves((prev) => [
              ...prev,
              { san: reply.san, uci: `${reply.from}${reply.to}${reply.promotion ?? ''}` },
            ]);
          }
        } catch {
          // ignore stale move
        }
      }

      setBubbles((prev) =>
        [coachComment, prev[0] || "Okay, your pieces are developing nicely! I'm impressed."].slice(0, 2)
      );
      speakLevy(coachComment);
    } finally {
      if (sessionId === sessionRef.current) setThinking(false);
    }
  }

  function startNewGame(targetSetupId: string, colorOverride?: 'white' | 'black') {
    const sessionId = ++sessionRef.current;
    const setup = START_SETUPS.find((s) => s.id === targetSetupId) || START_SETUPS[0];
    const targetColor = colorOverride || setup.defaultColor;
    setActiveDemo(null);
    setDemoAutoPlaying(false);
    setSetupId(setup.id);
    setUserColor(targetColor);
    setHintMove(null);
    setAiReply('');
    setAiError('');
    setSelectedSquare(null);
    setThinking(false);
    setBotModeLabel('');

    chess.reset();
    if (setup.pgn) chess.loadPgn(setup.pgn);

    const hist = chess.history({ verbose: true });
    setMoves(
      hist.map((m) => ({
        san: m.san,
        uci: `${m.from}${m.to}${m.promotion ?? ''}`,
      }))
    );
    const startFen = chess.fen();
    setFen(startFen);
    setBoardResetKey((k) => k + 1);
    const intro = `${setup.label} · ${getLevyLine('greeting')}`;
    setBubbles([intro]);

    const turnColor = chess.turn() === 'w' ? 'white' : 'black';
    if (turnColor !== targetColor) {
      void (async () => {
        setThinking(true);
        try {
          const res = await getStockfishEngine().playHumanMove(startFen, targetBotElo, opponentBook);
          if (sessionId !== sessionRef.current) return;
          if (res.uci && res.uci.length >= 4) {
            try {
              const reply = chess.move({
                from: res.uci.slice(0, 2),
                to: res.uci.slice(2, 4),
                promotion: res.uci.length > 4 ? res.uci[4] : 'q',
              });
              if (reply) {
                playSoundForMove(reply);
                setFen(chess.fen());
                setMoves((prev) => [
                  ...prev,
                  { san: reply.san, uci: `${reply.from}${reply.to}${reply.promotion ?? ''}` },
                ]);
              }
            } catch {
              // ignore
            }
          }
        } finally {
          if (sessionId === sessionRef.current) setThinking(false);
        }
      })();
    }
  }

  function handleUserMove(from: string, to: string): boolean {
    if (thinking) return false;
    const turnColor = chess.turn() === 'w' ? 'white' : 'black';
    if (turnColor !== userColor) return false;

    const prevEval = liveEval.cp;
    const sessionId = sessionRef.current;
    try {
      const m = chess.move({ from, to, promotion: 'q' });
      if (!m) return false;
      playSoundForMove(m);
      const nextFen = chess.fen();
      setFen(nextFen);
      setHintMove(null);
      setAiReply('');
      setSelectedSquare(null);
      setMoves((prev) => [
        ...prev,
        { san: m.san, uci: `${m.from}${m.to}${m.promotion ?? ''}` },
      ]);
      void triggerBotReply(nextFen, prevEval, sessionId);
      return true;
    } catch {
      return false;
    }
  }

  function handleTakeback() {
    if (thinking || moves.length === 0) return;
    sessionRef.current += 1;
    if (activeDemo) {
      setActiveDemo(null);
      setDemoAutoPlaying(false);
      setBoardResetKey((k) => k + 1);
    }
    chess.undo();
    if ((chess.turn() === 'w' ? 'white' : 'black') !== userColor) {
      chess.undo();
    }
    const hist = chess.history({ verbose: true });
    setFen(chess.fen());
    setMoves(
      hist.map((m) => ({
        san: m.san,
        uci: `${m.from}${m.to}${m.promotion ?? ''}`,
      }))
    );
    setHintMove(null);
    const line = getLevyLine('takeback');
    setBubbles([line]);
    speakLevy(line);
  }

  async function handleCoachHint() {
    if (thinking) return;
    setThinking(true);
    try {
      const ev = await getStockfishEngine().evaluate(fen, 11);
      if (ev.bestMove) {
        const san = uciToSan(fen, ev.bestMove) || ev.bestMove;
        setHintMove({ uci: ev.bestMove, san });
        const hintLine = `Check out ${san}! (${formatEval(ev.cp, ev.mate)}) — ${getLevyLine('hint')}`;
        setBubbles((prev) => [hintLine, prev[0] || ''].filter(Boolean));
        speakLevy(`Check out ${san}`);

        const settings = loadCoachSettings();
        if (settings.apiKey.trim()) {
          setAiLoading(true);
          setAiError('');
          try {
            const res = await fetch('/api/coach', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                provider: settings.provider,
                apiKey: settings.apiKey,
                model: settings.model,
                mode: 'position',
                question: `Explain in 2 punchy Coach Levy sentences why ${san} is strong here.`,
                context: {
                  openingName: START_SETUPS.find((s) => s.id === setupId)?.label,
                  structureTag: setupId.toUpperCase(),
                  userColor,
                  moveNumber: Math.ceil(moves.length / 2) + 1,
                  fen,
                  opponentPrevSan: moves[moves.length - 1]?.san || null,
                  playedSan: '(thinking)',
                  bestMoveSan: san,
                  evalBeforeFormatted: formatEval(ev.cp, ev.mate),
                  evalAfterFormatted: formatEval(ev.cp, ev.mate),
                },
              }),
            });
            const data = await res.json();
            if (res.ok && data.reply) setAiReply(data.reply);
            else if (!res.ok) setAiError(data.error || '');
          } finally {
            setAiLoading(false);
          }
        }
      }
    } finally {
      setThinking(false);
    }
  }

  const lastMove = moves[moves.length - 1];
  const lastUserClassified = [...moves].reverse().find((m) => m.classification);
  const badgeSquare =
    lastMove?.classification && lastMove.uci.length >= 4
      ? lastMove.uci.slice(2, 4)
      : lastUserClassified && moves[moves.length - 2] === lastUserClassified
        ? lastUserClassified.uci.slice(2, 4)
        : null;
  const badgeClass =
    lastMove?.classification ||
    (lastUserClassified && moves[moves.length - 2] === lastUserClassified
      ? lastUserClassified.classification
      : null);

  const threatInfo = useMemo(() => {
    if (!showThreats) return { threats: [], arrows: [] };
    return detectOpponentThreats(fen, userColor);
  }, [showThreats, fen, userColor]);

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
      if (demoStepIdx === 0 || demoStepIdx === activeDemo.steps.length) {
        for (const a of activeDemo.finalArrows) {
          if (!list.some((x) => x.startSquare === a.startSquare && x.endSquare === a.endSquare)) {
            list.push(a);
          }
        }
      }
      return list;
    }
    const list: { startSquare: string; endSquare: string; color: string }[] = [];
    if (hintMove && hintMove.uci.length >= 4) {
      list.push({
        startSquare: hintMove.uci.slice(0, 2),
        endSquare: hintMove.uci.slice(2, 4),
        color: 'rgba(129, 182, 76, 0.9)',
      });
    }
    for (const a of threatInfo.arrows) {
      if (!list.some((x) => x.startSquare === a.startSquare && x.endSquare === a.endSquare)) {
        list.push(a);
      }
    }
    return list;
  }, [activeDemo, currentDemoStep, demoStepIdx, hintMove, threatInfo.arrows]);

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
    if (lastMove && lastMove.uci.length >= 4) {
      styles[lastMove.uci.slice(0, 2)] = { backgroundColor: 'rgba(245, 246, 130, 0.42)' };
      styles[lastMove.uci.slice(2, 4)] = { backgroundColor: 'rgba(245, 246, 130, 0.58)' };
    }
    if (selectedSquare) {
      styles[selectedSquare] = { backgroundColor: 'rgba(129, 182, 76, 0.55)' };
    }
    return styles;
  }, [activeDemo, currentDemoStep, lastMove, selectedSquare]);

  const currentSetup = START_SETUPS.find((s) => s.id === setupId) || START_SETUPS[0];

  const coachChatContext = useMemo(() => {
    const pgnTokens: string[] = [];
    for (let i = 0; i < moves.length; i++) {
      if (i % 2 === 0) {
        pgnTokens.push(`${Math.floor(i / 2) + 1}. ${moves[i].san}`);
      } else {
        pgnTokens.push(moves[i].san);
      }
    }
    const evalFormatted = formatEval(liveEval.cp, liveEval.mate);
    const fullGameSummary = [
      `Practice Session Setup: ${currentSetup.label}`,
      `Student Color: ${userColor} | Adaptive Bot Strength: ~${targetBotElo} Elo`,
      `Moves Played (${moves.length} plies): ${pgnTokens.length > 0 ? pgnTokens.join(' ') : 'Start position'}`,
    ].join('\n');

    return {
      username: activeUser,
      openingName: currentSetup.label,
      setupLabel: currentSetup.label,
      structureTag: setupId.toUpperCase(),
      userColor,
      moveNumber: Math.ceil(moves.length / 2) + 1,
      phase: moves.length < 16 ? 'opening' : 'middlegame',
      fen,
      opponentPrevSan: moves[moves.length - 1]?.san ?? null,
      playedSan: lastUserClassified?.san ?? moves[moves.length - 1]?.san ?? null,
      bestMoveSan: hintMove?.san ?? null,
      evalBeforeFormatted: evalFormatted,
      evalAfterFormatted: evalFormatted,
      fullGameSummary,
    };
  }, [
    activeUser,
    currentSetup.label,
    setupId,
    userColor,
    targetBotElo,
    moves,
    fen,
    lastUserClassified,
    hintMove,
    liveEval.cp,
    liveEval.mate,
  ]);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* LEFT: Chess.com Play Coach Board + EvalBar (7/12) */}
      <div className="space-y-2 lg:col-span-7">
        {/* Opponent Bar with Adaptive Target Elo */}
        <div className="flex flex-wrap items-center justify-between gap-2 pl-8 pr-1">
          <div className="flex items-center gap-2.5">
            <CoachAvatar size={34} />
            <div>
              <div className="flex items-center gap-1.5 text-sm font-bold text-white">
                <span>Coach Levy</span>
                <span className="rounded bg-[#81b64c]/20 px-1.5 py-0.5 text-xs font-black text-[#95c95e]">
                  ~{targetBotElo} Elo
                </span>
              </div>
              <div className="text-[11px] text-[#8b8987]">
                {thinking
                  ? 'Thinking...'
                  : botModeLabel || `Your opponents (${opponentAvgElo}) + ${eloOffset} Elo`}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 rounded bg-[#262522] p-1">
            <Gauge className="mx-1 h-3.5 w-3.5 text-[#81b64c]" />
            {[0, 100, 200, 300].map((off) => (
              <button
                key={off}
                type="button"
                onClick={() => setEloOffset(off)}
                className={`rounded px-2 py-0.5 text-[11px] font-bold transition ${
                  eloOffset === off
                    ? 'bg-[#81b64c] text-white'
                    : 'text-[#9d9b98] hover:text-white'
                }`}
              >
                +{off}
              </button>
            ))}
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
                  onClick={closeCoachDemo}
                  className="rounded bg-[#312f2c] p-1 text-[#d6d5d1] hover:text-white"
                  title="Back to Practice"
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

        {/* EvalBar + Classic Green Chessboard */}
        <div className="flex items-stretch gap-2">
          <div className="h-[360px] sm:h-[500px] lg:h-[540px]">
            <EvalBar cp={liveEval.cp} mate={liveEval.mate} orientation={userColor} />
          </div>

          <div className="flex-1 max-w-[540px] overflow-hidden rounded-[4px] shadow-2xl">
            <Chessboard
              key={boardResetKey}
              options={{
                id: `play-coach-board-${boardResetKey}`,
                position: displayedFen,
                boardOrientation: userColor,
                allowDragging: !thinking && !activeDemo,
                animationDurationInMs: 160,
                arrows,
                squareStyles,
                darkSquareStyle: { backgroundColor: '#779556' },
                lightSquareStyle: { backgroundColor: '#ebecd0' },
                squareRenderer: ({ piece, square, children }) => (
                  <div className="relative h-full w-full">
                    {children}
                    {piece && !activeDemo && badgeSquare === square && badgeClass && (
                      <div className="pointer-events-none absolute -right-1 -top-1 z-20">
                        <MoveBadge classification={badgeClass} size="board" />
                      </div>
                    )}
                  </div>
                ),
                onPieceDrop: ({ sourceSquare, targetSquare }) => {
                  if (!targetSquare || activeDemo) return false;
                  return handleUserMove(sourceSquare, targetSquare);
                },
                onSquareClick: ({ square }) => {
                  if (thinking || activeDemo) return;
                  if (!selectedSquare) setSelectedSquare(square);
                  else if (selectedSquare === square) setSelectedSquare(null);
                  else if (!handleUserMove(selectedSquare, square)) setSelectedSquare(square);
                },
              }}
            />
          </div>
        </div>

        {/* Bottom Player Bar */}
        <div className="flex items-center justify-between pl-8 pr-1">
          <div className="flex items-center gap-2.5">
            <PawnAvatar size={34} />
            <div className="text-sm font-bold text-white capitalize">{activeUser}</div>
          </div>

          <div className="flex items-center gap-1.5">
            {START_SETUPS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => startNewGame(s.id)}
                className={`rounded px-2 py-1 text-[11px] font-bold transition ${
                  setupId === s.id
                    ? 'bg-[#81b64c] text-white'
                    : 'bg-[#262522] text-[#9d9b98] hover:bg-[#312f2c] hover:text-white'
                }`}
              >
                {s.id === 'standard' ? 'Std' : s.id.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* RIGHT: Chess.com Practice Coach Panel (5/12) */}
      <div className="flex flex-col overflow-hidden rounded-lg bg-[#262522] shadow-xl lg:col-span-5">
        <div className="flex items-center justify-between border-b border-[#34322e] bg-[#21201d] px-4 py-3">
          <button
            type="button"
            onClick={() => setShowThreats((v) => !v)}
            className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] font-bold transition ${
              showThreats
                ? 'bg-[#ca3431] text-white'
                : 'bg-[#312f2c] text-[#9d9b98] hover:text-white'
            }`}
            title="Mostrar flechas rojas con amenazas del rival"
          >
            <AlertTriangle className="h-3.5 w-3.5" /> Amenazas
          </button>
          <h1 className="text-sm font-black text-white">Practice · Coach Levy</h1>
          <button
            type="button"
            onClick={() => {
              const next = !voiceOn;
              setVoiceOn(next);
              setLevyVoiceEnabled(next);
              if (next) speakLevy("I'm just a chill guy who can improve your chess game!");
            }}
            className={`rounded p-1.5 transition ${
              voiceOn ? 'bg-[#81b64c]/25 text-[#81b64c]' : 'text-[#9d9b98] hover:text-white'
            }`}
            title={voiceOn ? 'Coach Levy Voice ON' : 'Coach Levy Voice OFF'}
          >
            {voiceOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>
        </div>

        {/* Right-Panel Mode Tabs: Practice vs Coach Chat */}
        <div className="grid grid-cols-2 border-b border-[#34322e] bg-[#21201d]">
          <button
            type="button"
            onClick={() => setRightTab('practice')}
            className={`relative flex items-center justify-center gap-1.5 py-2.5 text-xs font-bold transition ${
              rightTab === 'practice' ? 'text-white' : 'text-[#9d9b98] hover:text-white'
            }`}
          >
            <Swords className="h-3.5 w-3.5 text-[#81b64c]" />
            <span>Practice</span>
            {rightTab === 'practice' && (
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
            {rightTab === 'chat' && (
              <span className="absolute inset-x-0 bottom-0 h-[3px] bg-[#81b64c]" />
            )}
          </button>
        </div>

        {/* Practice Tab Content */}
        {rightTab === 'practice' && (
          <>
            {/* Coach Avatar + White Speech Bubbles */}
            <div className="p-4">
              <div className="flex items-start gap-3">
                <CoachAvatar size={60} />
                <div className="flex-1 space-y-2">
                  {bubbles.map((text, idx) => (
                    <div
                      key={idx}
                      className="relative rounded-xl bg-white px-3.5 py-2.5 text-[13px] font-semibold leading-snug text-[#262522] shadow-sm"
                    >
                      {idx === 0 && (
                        <span
                          className="absolute -left-2 top-4 h-0 w-0 border-y-[6px] border-r-[8px] border-y-transparent border-r-white"
                          aria-hidden="true"
                        />
                      )}
                      {text}
                    </div>
                  ))}
                </div>
              </div>

              {(aiLoading || aiReply || aiError) && (
                <div className="mt-3 rounded-md border border-[#383633] bg-[#1e1d1a] p-3 text-xs">
                  {aiLoading ? (
                    <span className="flex items-center gap-1.5 text-[#9d9b98]">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#81b64c]" /> Coach IA...
                    </span>
                  ) : aiError ? (
                    <button
                      type="button"
                      onClick={() => window.dispatchEvent(new Event('open-coach-settings'))}
                      className="flex items-center gap-1 text-[#f0c15c] underline"
                    >
                      <KeyRound className="h-3.5 w-3.5" /> {aiError}
                    </button>
                  ) : (
                    <div className="max-h-36 space-y-1 overflow-y-auto">
                      {renderCoachText(aiReply)}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-y border-[#34322e] bg-[#21201d] px-4 py-2 text-xs">
              <span className="font-bold text-[#d6d5d1]">{currentSetup.label}</span>
              <span className="font-mono text-[#9d9b98]">
                {formatEval(liveEval.cp, liveEval.mate)}
              </span>
            </div>

            <div className="flex-1 overflow-y-auto bg-[#21201d] px-3 py-2 max-h-[260px]">
              <div className="space-y-0.5 font-mono text-xs">
                {Array.from({ length: Math.ceil(moves.length / 2) }).map((_, rowIdx) => {
                  const w = moves[rowIdx * 2];
                  const b = moves[rowIdx * 2 + 1];
                  return (
                    <div
                      key={rowIdx}
                      className={`grid grid-cols-12 items-center rounded px-2 py-1 ${
                        rowIdx % 2 === 0 ? 'bg-[#262522]/60' : ''
                      }`}
                    >
                      <span className="col-span-2 text-[#7c7a76]">{rowIdx + 1}.</span>
                      <span className="col-span-5 flex items-center gap-1.5 text-white">
                        {w?.classification && (
                          <MoveBadge classification={w.classification} size="xs" />
                        )}
                        {w?.san || ''}
                      </span>
                      <span className="col-span-5 flex items-center gap-1.5 text-white">
                        {b?.classification && (
                          <MoveBadge classification={b.classification} size="xs" />
                        )}
                        {b?.san || ''}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="mt-auto border-t border-[#34322e] bg-[#262522] p-3">
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => startNewGame(setupId, userColor)}
                  className="btn-chess-dark flex items-center justify-center gap-1.5 rounded-md py-3 text-xs"
                  title="Reiniciar"
                >
                  <Flag className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  disabled={thinking}
                  onClick={handleCoachHint}
                  className="btn-chess-green flex items-center justify-center gap-1.5 rounded-md py-3 text-xs"
                  title="Pista del Coach"
                >
                  {thinking ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Lightbulb className="h-5 w-5" />
                  )}
                </button>

                <button
                  type="button"
                  disabled={thinking || moves.length === 0}
                  onClick={handleTakeback}
                  className="btn-chess-dark flex items-center justify-center gap-1.5 rounded-md py-3 text-xs"
                  title="Deshacer jugada"
                >
                  <Undo2 className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-2.5 flex items-center justify-between text-[11px] font-semibold text-[#9d9b98]">
                <button
                  type="button"
                  onClick={() => startNewGame(setupId, userColor === 'white' ? 'black' : 'white')}
                  className="flex items-center gap-1 hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Jugar con{' '}
                  {userColor === 'white' ? 'Negras' : 'Blancas'}
                </button>
                <span>Libro real de tus rivales</span>
              </div>
            </div>
          </>
        )}

        {/* Persistent Coach Chat Tab Content */}
        <div className={rightTab === 'chat' ? 'flex flex-1 min-h-0 flex-col p-3' : 'hidden'}>
          <div className="mb-2 flex items-center justify-between rounded bg-[#1e1d1a] px-3 py-1.5 text-xs">
            <span className="truncate font-bold text-[#d6d5d1]">{currentSetup.label}</span>
            <span className="font-mono font-bold text-[#9d9b98]">
              {formatEval(liveEval.cp, liveEval.mate)}
            </span>
          </div>
          <InteractiveCoachChat
            expanded={true}
            threadKey={`coach-${activeUser.toLowerCase()}`}
            username={activeUser}
            context={coachChatContext}
            bestMoveSan={hintMove?.san || null}
            activeDemoId={activeDemo?.id || null}
            onSelectDemo={launchCoachDemo}
          />
        </div>
      </div>
    </div>
  );
}

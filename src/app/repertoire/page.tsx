'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Chess } from 'chess.js';
import { Chessboard } from 'react-chessboard';
import {
  ArrowRight,
  BookMarked,
  CalendarCheck2,
  CheckCircle2,
  Compass,
  Eye,
  Flame,
  Gauge,
  KeyRound,
  Lightbulb,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Swords,
  Target,
  Trash2,
  Undo2,
} from 'lucide-react';
import { EvalBar } from '@/components/EvalBar';
import { CoachAvatar, MoveBadge, PawnAvatar } from '@/components/ChessComUI';
import { MiniChessBoard } from '@/components/MiniChessBoard';
import { renderCoachText } from '@/components/CoachPanel';
import {
  DECISION_RULES,
  KID_KIA_LESSONS,
  type CoachArrow,
  type DecisionRuleCard,
  type RepertoireLesson,
} from '@/lib/kid-kia-curriculum';
import { formatEval, uciToSan } from '@/lib/chess-utils';
import { loadCoachSettings, loadSavedUsername } from '@/lib/coach-storage';
import { getStockfishEngine } from '@/lib/stockfish-client';
import type { HydratedDailyPuzzle } from '@/app/api/daily-puzzles/route';

interface CustomLine {
  id: number;
  title: string;
  system: string;
  color: 'white' | 'black';
  pgn: string;
  notes: string;
}

interface LessonProgressItem {
  completedCount: number;
  bestAccuracy: number;
  streak: number;
  nextReviewAt: number;
}

interface OpponentScoutItem {
  key: string;
  label: string;
  description: string;
  system: 'KIA' | 'KID';
  userColor: 'white' | 'black';
  games: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  samplePgn: string;
  sampleFen: string;
  sampleGameId: string;
  recommendedPlan: string;
}

interface AdaptiveProfile {
  userCurrentElo: number;
  opponentAvgElo: number;
  targetTrainingElo: number;
  opponentBook: Record<string, { uci: string; weight: number }[]>;
}

type LabTab = 'daily' | 'lessons' | 'scout' | 'rules' | 'custom';
type BoardMode = 'daily' | 'lesson' | 'spar' | 'demo' | 'record';

function getLessonPreviewData(lesson: RepertoireLesson): { fen: string; arrows: CoachArrow[] } {
  try {
    const c = new Chess();
    if (lesson.setupPgn) c.loadPgn(lesson.setupPgn);
    // Apply opening opponent move if step 0 isOpponent so preview matches interactive start
    let firstArrows: CoachArrow[] = [];
    if (lesson.steps[0]?.isOpponent) {
      c.move(lesson.steps[0].san);
      firstArrows = lesson.steps[0].arrows || lesson.steps[1]?.arrows || [];
    } else {
      firstArrows = lesson.steps[0]?.arrows || [];
    }
    return { fen: c.fen(), arrows: firstArrows };
  } catch {
    return { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', arrows: [] };
  }
}

export default function RepertoireLabPage() {
  const [activeTab, setActiveTab] = useState<LabTab>('daily');
  const [systemFilter, setSystemFilter] = useState<'ALL' | 'KID' | 'KIA' | 'Pirc'>('ALL');
  const [activeUser, setActiveUser] = useState('SeriousDaniel');

  // Adaptive Elo profile (real opponent average + 200!)
  const [adaptive, setAdaptive] = useState<AdaptiveProfile>({
    userCurrentElo: 1000,
    opponentAvgElo: 1000,
    targetTrainingElo: 1200,
    opponentBook: {},
  });
  const [eloBoost, setEloBoost] = useState(200);
  const effectiveBotElo = Math.max(
    700,
    Math.min(2500, Math.round((adaptive.opponentAvgElo + eloBoost) / 10) * 10)
  );

  // Daily 5 KID + 5 KIA puzzles
  const [dailyKid, setDailyKid] = useState<HydratedDailyPuzzle[]>([]);
  const [dailyKia, setDailyKia] = useState<HydratedDailyPuzzle[]>([]);
  const [dailySeed, setDailySeed] = useState(0);
  const [dailyLoading, setDailyLoading] = useState(true);
  const [activeDaily, setActiveDaily] = useState<HydratedDailyPuzzle | null>(null);
  const [dailySolvedState, setDailySolvedState] = useState<'idle' | 'solved' | 'wrong'>('idle');

  // Server data
  const [progress, setProgress] = useState<Record<string, LessonProgressItem>>({});
  const [customLines, setCustomLines] = useState<CustomLine[]>([]);
  const [opponentScout, setOpponentScout] = useState<OpponentScoutItem[]>([]);
  const [loadingMeta, setLoadingMeta] = useState(true);

  // Board state — with boardResetKey to prevent piece-flying glitches when switching positions!
  const [boardMode, setBoardMode] = useState<BoardMode>('daily');
  const [boardResetKey, setBoardResetKey] = useState(1);
  const [activeLesson, setActiveLesson] = useState<RepertoireLesson>(KID_KIA_LESSONS[0]);
  const [chess] = useState(() => new Chess());
  const [fen, setFen] = useState(chess.fen());
  const [orientation, setOrientation] = useState<'white' | 'black'>('black');
  const [stepIdx, setStepIdx] = useState(0);
  const [lessonCompleted, setLessonCompleted] = useState(false);
  const [mistakesInLesson, setMistakesInLesson] = useState(0);
  const [userStepsCount, setUserStepsCount] = useState(0);
  const [showPatternArrows, setShowPatternArrows] = useState(true);
  const [showHint, setShowHint] = useState(false);
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [boardArrows, setBoardArrows] = useState<CoachArrow[]>([]);
  const [lastMoveSquares, setLastMoveSquares] = useState<{ from: string; to: string } | null>(null);
  const [lastBadge, setLastBadge] = useState<{ square: string; type: 'best' | 'mistake' } | null>(
    null
  );
  const [coachHeadline, setCoachHeadline] = useState('');
  const [coachBody, setCoachBody] = useState('');
  const [evalCp, setEvalCp] = useState(0);
  const [evalMate, setEvalMate] = useState<number | null>(null);
  const [headerLabel, setHeaderLabel] = useState('Puzzles Diarios KID & KIA');

  // Live Adaptive Sparring state
  const [sparThinking, setSparThinking] = useState(false);
  const [sparMoves, setSparMoves] = useState<string[]>([]);
  const [botSourceTag, setBotSourceTag] = useState('');
  const sessionRef = useRef(0);
  const autoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // AI Coach deep explanation
  const [aiLoading, setAiLoading] = useState(false);
  const [aiReply, setAiReply] = useState('');
  const [aiError, setAiError] = useState('');

  // Custom line creator state
  const [recordMoves, setRecordMoves] = useState<string[]>([]);
  const [customTitle, setCustomTitle] = useState('');
  const [customSystem, setCustomSystem] = useState<'KID' | 'KIA' | 'Pirc'>('KID');
  const [customColor, setCustomColor] = useState<'white' | 'black'>('black');
  const [customNotes, setCustomNotes] = useState('');
  const [savingCustom, setSavingCustom] = useState(false);

  const clearAutoTimer = useCallback(() => {
    if (autoTimerRef.current) {
      clearTimeout(autoTimerRef.current);
      autoTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearAutoTimer();
  }, [clearAutoTimer]);

  // Precompute visual previews for all 10 lessons once
  const lessonPreviews = useMemo(() => {
    const map: Record<string, { fen: string; arrows: CoachArrow[] }> = {};
    for (const l of KID_KIA_LESSONS) {
      map[l.id] = getLessonPreviewData(l);
    }
    return map;
  }, []);

  const loadDailyPuzzleOnBoard = useCallback(
    (p: HydratedDailyPuzzle) => {
      clearAutoTimer();
      sessionRef.current += 1;
      setBoardMode('daily');
      setActiveDaily(p);
      setDailySolvedState('idle');
      setOrientation(p.userColor);
      setShowHint(false);
      setSelectedSquare(null);
      setLastBadge(null);
      setLastMoveSquares(null);
      setBoardArrows([]);
      setAiReply('');
      setAiError('');
      setSparThinking(false);
      setHeaderLabel(`Reto Diario ${p.system} · ~${p.eloRating} Elo`);

      chess.reset();
      if (p.pgn) {
        chess.loadPgn(p.pgn);
        const hist = chess.history({ verbose: true });
        const last = hist[hist.length - 1];
        if (last) setLastMoveSquares({ from: last.from, to: last.to });
      } else {
        chess.load(p.fen);
      }

      setFen(chess.fen());
      setBoardResetKey((k) => k + 1); // instant snap — zero flying pieces!
      setCoachHeadline(p.title);
      setCoachBody(p.hintText);
    },
    [chess, clearAutoTimer]
  );

  const loadAllData = useCallback(
    async (seedValue = 0) => {
      setLoadingMeta(true);
      setDailyLoading(true);
      try {
        const saved = loadSavedUsername();
        if (saved) setActiveUser(saved);
        const uParam = saved ? `username=${encodeURIComponent(saved)}` : '';

        const [repRes, profRes, dailyRes] = await Promise.all([
          fetch(`/api/repertoire${uParam ? `?${uParam}` : ''}`, { cache: 'no-store' }),
          fetch(`/api/adaptive-profile${uParam ? `?${uParam}` : ''}`, { cache: 'no-store' }),
          fetch(
            `/api/daily-puzzles?${uParam ? `${uParam}&` : ''}seed=${seedValue}`,
            { cache: 'no-store' }
          ),
        ]);

        const repData = await repRes.json();
        const profData = await profRes.json();
        const dailyData = await dailyRes.json();

        if (repData.activeUsername) setActiveUser(repData.activeUsername);
        setProgress(repData.progress || {});
        setCustomLines(repData.customLines || []);
        setOpponentScout(repData.opponentScout || []);

        setAdaptive({
          userCurrentElo: profData.userCurrentElo || 1000,
          opponentAvgElo: profData.opponentAvgElo || 1000,
          targetTrainingElo: profData.targetTrainingElo || 1200,
          opponentBook: profData.opponentBook || {},
        });

        const kids: HydratedDailyPuzzle[] = dailyData.kidPuzzles || [];
        const kias: HydratedDailyPuzzle[] = dailyData.kiaPuzzles || [];
        setDailyKid(kids);
        setDailyKia(kias);

        const firstUnsolved =
          kids.find((x) => !x.solvedToday) ||
          kias.find((x) => !x.solvedToday) ||
          kids[0] ||
          kias[0] ||
          null;
        if (firstUnsolved) {
          loadDailyPuzzleOnBoard(firstUnsolved);
        }
      } finally {
        setLoadingMeta(false);
        setDailyLoading(false);
      }
    },
    [loadDailyPuzzleOnBoard]
  );

  useEffect(() => {
    loadAllData(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Only schedules an opponent reply AFTER the user plays a move inside a lesson
  const scheduleOpponentReply = useCallback(
    (lesson: RepertoireLesson, idx: number, sessionId: number) => {
      clearAutoTimer();
      const step = lesson.steps[idx];
      if (!step || !step.isOpponent) return;

      autoTimerRef.current = setTimeout(() => {
        if (sessionId !== sessionRef.current) return;
        try {
          const m = chess.move(step.san);
          if (!m) return;
          setFen(chess.fen());
          setLastMoveSquares({ from: m.from, to: m.to });
          setLastBadge(null);
          const nextIdx = idx + 1;
          setStepIdx(nextIdx);
          const nextStep = lesson.steps[nextIdx];
          if (!nextStep) {
            setLessonCompleted(true);
            setCoachHeadline('¡Plan dominado!');
            setCoachBody(lesson.keyTakeaway);
            setBoardArrows(step.arrows || []);
          } else if (nextStep.isOpponent) {
            scheduleOpponentReply(lesson, nextIdx, sessionId);
          } else {
            setCoachHeadline(`Rival jugó ${m.san} — Tu turno`);
            setCoachBody(nextStep.prompt || step.explanation);
            setBoardArrows(step.arrows || []);
          }
        } catch {
          // ignore
        }
      }, 420);
    },
    [chess, clearAutoTimer]
  );

  const startLesson = useCallback(
    (lesson: RepertoireLesson) => {
      clearAutoTimer();
      sessionRef.current += 1;
      setBoardMode('lesson');
      setActiveLesson(lesson);
      setOrientation(lesson.color);
      setSparThinking(false);
      setSparMoves([]);
      setLessonCompleted(false);
      setMistakesInLesson(0);
      setUserStepsCount(lesson.steps.filter((s) => !s.isOpponent).length);
      setShowHint(false);
      setSelectedSquare(null);
      setLastBadge(null);
      setAiReply('');
      setAiError('');
      setHeaderLabel(`${lesson.system} · ${lesson.tag}`);

      chess.reset();
      if (lesson.setupPgn) {
        chess.loadPgn(lesson.setupPgn);
      }

      // Immediately apply any leading opponent move(s) so there is ZERO 1-second delayed jump!
      let startIdx = 0;
      let initialArrows: CoachArrow[] = [];
      let introHeadline = lesson.shortTitle;
      let introBody = lesson.summary;

      while (lesson.steps[startIdx]?.isOpponent) {
        const oppStep = lesson.steps[startIdx];
        chess.move(oppStep.san);
        initialArrows = oppStep.arrows || [];
        introHeadline = `Rival jugó ${oppStep.san} — Tu turno`;
        introBody = oppStep.explanation;
        startIdx += 1;
      }

      const firstUserStep = lesson.steps[startIdx];
      if (firstUserStep?.prompt) {
        introBody = firstUserStep.prompt;
      }

      const hist = chess.history({ verbose: true });
      const last = hist[hist.length - 1];
      setLastMoveSquares(last ? { from: last.from, to: last.to } : null);
      setFen(chess.fen());
      setBoardResetKey((k) => k + 1); // instant clean snap — no ghost pieces!
      setStepIdx(startIdx);
      setBoardArrows(initialArrows);
      setCoachHeadline(introHeadline);
      setCoachBody(introBody);
      setEvalCp(0);
      setEvalMate(null);
    },
    [chess, clearAutoTimer]
  );

  async function saveLessonCompletion(lessonId: string, mistakes: number, totalUserSteps: number) {
    const acc = Math.max(
      40,
      Math.round(((Math.max(1, totalUserSteps) - mistakes * 0.5) / Math.max(1, totalUserSteps)) * 100)
    );
    try {
      const res = await fetch('/api/repertoire/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lessonId, username: activeUser || 'default', accuracy: acc }),
      });
      if (res.ok) {
        const updated = await res.json();
        setProgress((prev) => ({
          ...prev,
          [lessonId]: {
            completedCount: updated.completedCount,
            bestAccuracy: updated.bestAccuracy,
            streak: updated.streak,
            nextReviewAt: updated.nextReviewAt,
          },
        }));
      }
    } catch {
      // ignore
    }
  }

  async function markDailyPuzzleSolved(p: HydratedDailyPuzzle) {
    setDailyKid((prev) => prev.map((x) => (x.id === p.id ? { ...x, solvedToday: true } : x)));
    setDailyKia((prev) => prev.map((x) => (x.id === p.id ? { ...x, solvedToday: true } : x)));
    try {
      await fetch('/api/daily-puzzles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          puzzleId: p.id,
          system: p.system,
          username: activeUser || 'default',
        }),
      });
    } catch {
      // ignore
    }
  }

  function startCustomLineDrill(line: CustomLine) {
    const c = new Chess();
    try {
      c.loadPgn(line.pgn);
    } catch {
      return;
    }
    const hist = c.history({ verbose: true });
    const steps = hist.map((m) => {
      const isUser =
        (line.color === 'white' && m.color === 'w') ||
        (line.color === 'black' && m.color === 'b');
      return {
        san: m.san,
        isOpponent: !isUser,
        prompt: isUser ? `Sigue tu línea "${line.title}"` : undefined,
        explanation: isUser
          ? `¡Exacto! ${m.san}.${line.notes ? ` ${line.notes}` : ''}`
          : `Rival juega ${m.san}.`,
      };
    });

    const dynamicLesson: RepertoireLesson = {
      id: `custom-${line.id}`,
      title: line.title,
      shortTitle: line.title,
      system: (line.system === 'KIA' || line.system === 'Pirc' ? line.system : 'KID') as
        | 'KID'
        | 'KIA'
        | 'Pirc',
      color: line.color,
      difficulty: 'Intermedio',
      tag: 'Mi Repertorio',
      summary: line.notes || 'Tu línea personalizada.',
      keyTakeaway: line.notes || `Dominaste "${line.title}".`,
      setupPgn: '',
      steps,
    };

    setActiveTab('lessons');
    startLesson(dynamicLesson);
  }

  function loadDecisionRuleDemo(rule: DecisionRuleCard) {
    clearAutoTimer();
    sessionRef.current += 1;
    setBoardMode('demo');
    setOrientation(rule.color);
    chess.reset();
    chess.loadPgn(rule.demoPgn);
    const hist = chess.history({ verbose: true });
    const last = hist[hist.length - 1];
    setLastMoveSquares(last ? { from: last.from, to: last.to } : null);
    setFen(chess.fen());
    setBoardResetKey((k) => k + 1);
    setBoardArrows(rule.demoArrows);
    setLastBadge(null);
    setHeaderLabel(`Guía Visual · ${rule.badge}`);
    setCoachHeadline(rule.question);
    setCoachBody(rule.shortAnswer);
  }

  function startAdaptiveSparring(customSetup?: {
    pgn?: string;
    fen?: string;
    color: 'white' | 'black';
    title: string;
    plan: string;
  }) {
    clearAutoTimer();
    const sessionId = ++sessionRef.current;
    setBoardMode('spar');
    setShowHint(false);
    setLastBadge(null);
    setBoardArrows([]);
    setSparMoves([]);
    setBotSourceTag('');
    setAiReply('');

    let targetColor = orientation;
    if (customSetup) {
      chess.reset();
      if (customSetup.pgn) chess.loadPgn(customSetup.pgn);
      else if (customSetup.fen) chess.load(customSetup.fen);
      targetColor = customSetup.color;
      setOrientation(targetColor);
      setFen(chess.fen());
      setBoardResetKey((k) => k + 1);
      const hist = chess.history({ verbose: true });
      const last = hist[hist.length - 1];
      setLastMoveSquares(last ? { from: last.from, to: last.to } : null);
      setHeaderLabel(`Sparring vs Bot ~${effectiveBotElo} Elo · ${customSetup.title}`);
      setCoachHeadline(`Bot ~${effectiveBotElo} Elo (como tus rivales +${eloBoost})`);
      setCoachBody(customSetup.plan);
    } else {
      setHeaderLabel(`Sparring vs Bot ~${effectiveBotElo} Elo`);
      setCoachHeadline(`Jugando contra Bot ~${effectiveBotElo} Elo`);
      setCoachBody(
        `Calibrado a tus rivales de Chess.com (${adaptive.opponentAvgElo} + ${eloBoost} Elo). ¡Aplica el plan y gánale!`
      );
    }

    const currentTurn = chess.turn() === 'w' ? 'white' : 'black';
    if (currentTurn !== targetColor) {
      void playAdaptiveBotReply(chess.fen(), sessionId);
    }
  }

  async function playAdaptiveBotReply(currentFen: string, sessionId: number) {
    const check = new Chess(currentFen);
    if (check.isGameOver()) {
      setCoachHeadline(check.isCheckmate() ? '¡Jaque Mate!' : 'Tablas');
      return;
    }
    setSparThinking(true);
    try {
      const res = await getStockfishEngine().playHumanMove(
        currentFen,
        effectiveBotElo,
        adaptive.opponentBook
      );
      if (sessionId !== sessionRef.current) return;
      setEvalCp(res.cp);
      setEvalMate(res.mate);
      setBotSourceTag(
        res.fromOpponentBook
          ? 'Jugada real de tus rivales'
          : `Bot ~${effectiveBotElo} Elo`
      );
      if (res.uci && res.uci.length >= 4) {
        try {
          const reply = chess.move({
            from: res.uci.slice(0, 2),
            to: res.uci.slice(2, 4),
            promotion: res.uci.length > 4 ? res.uci[4] : 'q',
          });
          if (reply) {
            setFen(chess.fen());
            setLastMoveSquares({ from: reply.from, to: reply.to });
            setSparMoves((prev) => [...prev, reply.san]);
          }
        } catch {
          // ignore stale move
        }
      }
    } finally {
      if (sessionId === sessionRef.current) setSparThinking(false);
    }
  }

  function handleBoardMove(from: string, to: string): boolean {
    // 1. Custom line recording
    if (boardMode === 'record') {
      try {
        const m = chess.move({ from, to, promotion: 'q' });
        if (!m) return false;
        setFen(chess.fen());
        setLastMoveSquares({ from: m.from, to: m.to });
        setRecordMoves(chess.history());
        setSelectedSquare(null);
        return true;
      } catch {
        return false;
      }
    }

    // 2. Adaptive Sparring vs Bot (~1200 Elo)
    if (boardMode === 'spar') {
      if (sparThinking) return false;
      const turn = chess.turn() === 'w' ? 'white' : 'black';
      if (turn !== orientation) return false;
      const sessionId = sessionRef.current;
      try {
        const m = chess.move({ from, to, promotion: 'q' });
        if (!m) return false;
        const nextFen = chess.fen();
        setFen(nextFen);
        setLastMoveSquares({ from: m.from, to: m.to });
        setSparMoves((prev) => [...prev, m.san]);
        setSelectedSquare(null);
        void playAdaptiveBotReply(nextFen, sessionId);
        return true;
      } catch {
        return false;
      }
    }

    // 3. Daily 5 KID + 5 KIA Puzzle Mode
    if (boardMode === 'daily' && activeDaily) {
      if (dailySolvedState === 'solved') return false;
      const probe = new Chess(chess.fen());
      let attempted;
      try {
        attempted = probe.move({ from, to, promotion: 'q' });
      } catch {
        return false;
      }
      if (!attempted) return false;

      const clean = attempted.san.replace(/[+#]/g, '');
      const accepted = [activeDaily.bestSan, ...(activeDaily.altSans || [])].map((s) =>
        s.replace(/[+#]/g, '')
      );
      setSelectedSquare(null);

      if (accepted.includes(clean)) {
        chess.move({ from, to, promotion: 'q' });
        setFen(chess.fen());
        setLastMoveSquares({ from: attempted.from, to: attempted.to });
        setLastBadge({ square: attempted.to, type: 'best' });
        setDailySolvedState('solved');
        setBoardArrows(activeDaily.arrows || []);
        setCoachHeadline(`★ ¡Correcto! ${attempted.san}`);
        setCoachBody(activeDaily.explanation);
        void markDailyPuzzleSolved(activeDaily);
        return true;
      } else {
        setDailySolvedState('wrong');
        setLastBadge({ square: attempted.to, type: 'mistake' });
        setCoachHeadline(`${attempted.san} no es la mejor — intenta otra`);
        setCoachBody(activeDaily.hintText);
        return false;
      }
    }

    // 4. Guided Lesson Mode
    if (boardMode === 'lesson') {
      if (lessonCompleted) return false;
      const step = activeLesson.steps[stepIdx];
      if (!step || step.isOpponent) return false;

      const probe = new Chess(chess.fen());
      let attempted;
      try {
        attempted = probe.move({ from, to, promotion: 'q' });
      } catch {
        return false;
      }
      if (!attempted) return false;

      const cleanAttempt = attempted.san.replace(/[+#]/g, '');
      const accepted = [step.san, ...(step.altSans || [])].map((s) => s.replace(/[+#]/g, ''));
      setSelectedSquare(null);

      if (accepted.includes(cleanAttempt)) {
        const played = chess.move(step.san);
        const displayMove = played || attempted;
        setFen(chess.fen());
        setLastMoveSquares({ from: displayMove.from, to: displayMove.to });
        setLastBadge({ square: displayMove.to, type: 'best' });
        setShowHint(false);
        setCoachHeadline(`★ ¡Excelente! ${attempted.san}`);
        setCoachBody(step.explanation);
        setBoardArrows(step.arrows || []);

        const nextIdx = stepIdx + 1;
        setStepIdx(nextIdx);
        const nextStep = activeLesson.steps[nextIdx];
        if (!nextStep) {
          setLessonCompleted(true);
          void saveLessonCompletion(activeLesson.id, mistakesInLesson, userStepsCount);
        } else if (nextStep.isOpponent) {
          scheduleOpponentReply(activeLesson, nextIdx, sessionRef.current);
        }
        return true;
      } else {
        setMistakesInLesson((m) => m + 1);
        setLastBadge({ square: attempted.to, type: 'mistake' });
        setCoachHeadline(`${attempted.san} no es el plan — prueba otra`);
        setCoachBody(step.prompt || 'Pulsa Pista para ver la flecha.');
        return false;
      }
    }

    return false;
  }

  function handleShowHint() {
    if (boardMode === 'spar') {
      void (async () => {
        setSparThinking(true);
        try {
          const ev = await getStockfishEngine().evaluate(fen, 11);
          setEvalCp(ev.cp);
          setEvalMate(ev.mate);
          if (ev.bestMove && ev.bestMove.length >= 4) {
            const san = uciToSan(fen, ev.bestMove) || ev.bestMove;
            setBoardArrows([
              {
                startSquare: ev.bestMove.slice(0, 2),
                endSquare: ev.bestMove.slice(2, 4),
                color: 'rgba(129, 182, 76, 0.95)',
              },
            ]);
            setCoachHeadline(`Pista: ${san} (${formatEval(ev.cp, ev.mate)})`);
          }
        } finally {
          setSparThinking(false);
        }
      })();
      return;
    }

    if (boardMode === 'daily' && activeDaily) {
      setShowHint(true);
      const probe = new Chess(chess.fen());
      const m = probe.move(activeDaily.bestSan);
      if (m) {
        setBoardArrows([
          { startSquare: m.from, endSquare: m.to, color: 'rgba(129, 182, 76, 0.95)' },
        ]);
        setCoachHeadline(`Pista: mueve la pieza de ${m.from.toUpperCase()}`);
      }
      return;
    }

    const step = activeLesson.steps[stepIdx];
    if (!step || step.isOpponent) return;
    setShowHint(true);
    const probe = new Chess(chess.fen());
    const m = probe.move(step.san);
    if (m) {
      const merged: CoachArrow[] = [
        { startSquare: m.from, endSquare: m.to, color: 'rgba(129, 182, 76, 0.95)' },
        ...(step.arrows || []).filter(
          (a) => !(a.startSquare === m.from && a.endSquare === m.to)
        ),
      ];
      setBoardArrows(merged);
      setCoachHeadline(`Pista: mira ${m.from.toUpperCase()}`);
    }
  }

  function handleRevealMove() {
    if (boardMode === 'daily' && activeDaily) {
      const m = chess.move(activeDaily.bestSan);
      if (!m) return;
      setFen(chess.fen());
      setLastMoveSquares({ from: m.from, to: m.to });
      setLastBadge({ square: m.to, type: 'best' });
      setDailySolvedState('solved');
      setBoardArrows(activeDaily.arrows || []);
      setCoachHeadline(`Solución: ${activeDaily.bestSan}`);
      setCoachBody(activeDaily.explanation);
      return;
    }

    const step = activeLesson.steps[stepIdx];
    if (!step || step.isOpponent) return;
    const m = chess.move(step.san);
    if (!m) return;
    setFen(chess.fen());
    setLastMoveSquares({ from: m.from, to: m.to });
    setLastBadge({ square: m.to, type: 'best' });
    setCoachHeadline(`Solución: ${step.san}`);
    setCoachBody(step.explanation);
    setBoardArrows(step.arrows || []);

    const nextIdx = stepIdx + 1;
    setStepIdx(nextIdx);
    const nextStep = activeLesson.steps[nextIdx];
    if (!nextStep) {
      setLessonCompleted(true);
      void saveLessonCompletion(activeLesson.id, mistakesInLesson + 1, userStepsCount);
    } else if (nextStep.isOpponent) {
      scheduleOpponentReply(activeLesson, nextIdx, sessionRef.current);
    }
  }

  async function handleAskAiCoach() {
    setAiLoading(true);
    setAiError('');
    try {
      const settings = loadCoachSettings();
      const res = await fetch('/api/coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: settings.provider,
          apiKey: settings.apiKey,
          model: settings.model,
          mode: 'position',
          question: `Explícame en lenguaje sencillo (nivel ~${effectiveBotElo} Elo, sin notación pesada) qué pieza mover aquí y cuál es el plan.`,
          context: {
            openingName: headerLabel,
            structureTag: activeDaily?.system || activeLesson.system,
            userColor: orientation,
            moveNumber: Math.ceil(chess.history().length / 2) + 1,
            phase: 'middlegame',
            fen,
            bestMoveSan:
              boardMode === 'daily'
                ? activeDaily?.bestSan
                : activeLesson.steps[stepIdx]?.san || null,
            evalBeforeFormatted: formatEval(evalCp, evalMate),
            evalAfterFormatted: formatEval(evalCp, evalMate),
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) setAiError(data.error || 'Error consultando al Coach IA');
      else setAiReply(data.reply || '');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Error de red');
    } finally {
      setAiLoading(false);
    }
  }

  async function handleSaveCustomLine(e: React.FormEvent) {
    e.preventDefault();
    if (!customTitle.trim() || recordMoves.length === 0) return;
    setSavingCustom(true);
    try {
      const pgn = recordMoves
        .map((s, i) => (i % 2 === 0 ? `${Math.floor(i / 2) + 1}. ${s}` : s))
        .join(' ');
      const res = await fetch('/api/repertoire', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: activeUser || 'default',
          title: customTitle.trim(),
          system: customSystem,
          color: customColor,
          pgn,
          notes: customNotes.trim(),
        }),
      });
      if (res.ok) {
        setCustomTitle('');
        setCustomNotes('');
        setBoardMode('lesson');
        setRecordMoves([]);
        await loadAllData(dailySeed);
      }
    } finally {
      setSavingCustom(false);
    }
  }

  async function handleDeleteCustomLine(id: number) {
    await fetch(`/api/repertoire?id=${id}`, { method: 'DELETE' });
    await loadAllData(dailySeed);
  }

  const filteredLessons = useMemo(() => {
    if (systemFilter === 'ALL') return KID_KIA_LESSONS;
    return KID_KIA_LESSONS.filter((l) => l.system === systemFilter);
  }, [systemFilter]);

  const squareStyles = useMemo(() => {
    const styles: Record<string, React.CSSProperties> = {};
    if (lastMoveSquares) {
      styles[lastMoveSquares.from] = { backgroundColor: 'rgba(245, 246, 130, 0.42)' };
      styles[lastMoveSquares.to] = { backgroundColor: 'rgba(245, 246, 130, 0.58)' };
    }
    if (selectedSquare) {
      styles[selectedSquare] = { backgroundColor: 'rgba(129, 182, 76, 0.55)' };
    }
    return styles;
  }, [lastMoveSquares, selectedSquare]);

  const kidDone = dailyKid.filter((x) => x.solvedToday).length;
  const kiaDone = dailyKia.filter((x) => x.solvedToday).length;

  function goToNextDaily() {
    const all = [...dailyKid, ...dailyKia];
    if (all.length === 0) return;
    const idx = activeDaily ? all.findIndex((x) => x.id === activeDaily.id) : -1;
    const next = all[(idx + 1) % all.length];
    if (next) loadDailyPuzzleOnBoard(next);
  }

  return (
    <div className="space-y-4">
      {/* Top Banner with Real-Time Adaptive Bot Elo Badge */}
      <section className="overflow-hidden rounded-lg bg-[#262522] shadow-md">
        <div className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#81b64c] text-sm font-black text-white">
              KI
            </span>
            <div>
              <h1 className="text-lg font-black text-white">KID &amp; KIA Mastery Lab</h1>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#9d9b98]">
                <span className="text-[#81b64c] font-bold">
                  Diarios: {kidDone}/5 KID · {kiaDone}/5 KIA
                </span>
                <span>·</span>
                <span>Tu Elo: {adaptive.userCurrentElo}</span>
                <span>·</span>
                <span>Rivales avg: {adaptive.opponentAvgElo}</span>
              </div>
            </div>
          </div>

          {/* Adaptive Elo Control (+200 default!) */}
          <div className="flex flex-wrap items-center gap-2 rounded-lg bg-[#1e1d1a] px-3 py-2">
            <Gauge className="h-4 w-4 text-[#81b64c]" />
            <span className="text-xs font-bold text-white">
              Bot Adaptativo: <span className="text-[#81b64c]">{effectiveBotElo} Elo</span>
            </span>
            <div className="flex items-center gap-1 pl-1">
              {[0, 100, 200, 300].map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setEloBoost(b)}
                  className={`rounded px-2 py-0.5 text-[11px] font-bold transition ${
                    eloBoost === b
                      ? 'bg-[#81b64c] text-white'
                      : 'bg-[#312f2c] text-[#9d9b98] hover:text-white'
                  }`}
                >
                  +{b}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Sub-Tabs */}
        <div className="flex flex-wrap items-center gap-5 border-t border-[#34322e] px-4">
          {(
            [
              { id: 'daily', label: `Diarios (${kidDone + kiaDone}/10)`, icon: CalendarCheck2 },
              { id: 'lessons', label: 'Planes Visuales (10)', icon: Sparkles },
              { id: 'scout', label: `Tus Rivales (${opponentScout.length})`, icon: Target },
              { id: 'rules', label: 'Reglas Visuales', icon: Compass },
              { id: 'custom', label: `Mis Líneas (${customLines.length})`, icon: BookMarked },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`relative flex items-center gap-1.5 py-3 text-xs sm:text-[13px] font-bold transition ${
                activeTab === id ? 'text-white' : 'text-[#9d9b98] hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4 text-[#81b64c]" />
              {label}
              {activeTab === id && (
                <span className="absolute inset-x-0 bottom-0 h-[3px] rounded-t bg-[#81b64c]" />
              )}
            </button>
          ))}
        </div>
      </section>

      {/* MAIN 2-COLUMN WORKSPACE */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* LEFT: Interactive Chessboard + Coach Bubble (6/12) */}
        <div className="space-y-2.5 lg:col-span-6">
          <div className="flex items-center justify-between pl-8 pr-1">
            <div className="flex items-center gap-2">
              <CoachAvatar size={32} />
              <div>
                <div className="text-xs font-bold text-white">{headerLabel}</div>
                <div className="text-[11px] text-[#9d9b98]">
                  {sparThinking
                    ? `Bot ~${effectiveBotElo} Elo pensando...`
                    : boardMode === 'spar' && botSourceTag
                      ? botSourceTag
                      : orientation === 'white'
                        ? 'Juegas con Blancas (KIA)'
                        : 'Juegas con Negras (KID / Pirc)'}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowPatternArrows((v) => !v)}
              className="rounded bg-[#262522] px-2 py-1 text-[11px] font-bold text-[#9d9b98] hover:text-white"
            >
              Flechas: {showPatternArrows ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="flex items-stretch gap-2">
            <div className="h-[340px] sm:h-[460px]">
              <EvalBar cp={evalCp} mate={evalMate} orientation={orientation} />
            </div>

            <div className="flex-1 max-w-[460px] overflow-hidden rounded-[4px] shadow-2xl">
              <Chessboard
                key={boardResetKey}
                options={{
                  id: `kid-kia-board-${boardResetKey}`,
                  position: fen,
                  boardOrientation: orientation,
                  allowDragging: !sparThinking && boardMode !== 'demo',
                  animationDurationInMs: 160,
                  arrows: showPatternArrows || showHint ? boardArrows : [],
                  squareStyles,
                  darkSquareStyle: { backgroundColor: '#779556' },
                  lightSquareStyle: { backgroundColor: '#ebecd0' },
                  squareRenderer: ({ square, children }) => (
                    <div className="relative h-full w-full">
                      {children}
                      {lastBadge && lastBadge.square === square && (
                        <div className="pointer-events-none absolute -right-1 -top-1 z-20">
                          <MoveBadge classification={lastBadge.type} size="board" />
                        </div>
                      )}
                    </div>
                  ),
                  onPieceDrop: ({ sourceSquare, targetSquare }) => {
                    if (!targetSquare) return false;
                    return handleBoardMove(sourceSquare, targetSquare);
                  },
                  onSquareClick: ({ square }) => {
                    if (sparThinking || boardMode === 'demo') return;
                    if (!selectedSquare) setSelectedSquare(square);
                    else if (selectedSquare === square) setSelectedSquare(null);
                    else if (!handleBoardMove(selectedSquare, square)) setSelectedSquare(square);
                  },
                }}
              />
            </div>
          </div>

          {/* Player Footer */}
          <div className="flex items-center justify-between pl-8 pr-1 max-w-[492px]">
            <div className="flex items-center gap-2">
              <PawnAvatar size={28} />
              <span className="text-xs font-bold text-white capitalize">{activeUser}</span>
            </div>
            <div className="text-[11px] font-bold text-[#9d9b98]">
              {boardMode === 'lesson' &&
                `Paso ${Math.min(stepIdx + 1, activeLesson.steps.length)} / ${activeLesson.steps.length}`}
              {boardMode === 'spar' && sparMoves.length > 0 && (
                <span className="font-mono text-[#81b64c]">{sparMoves.slice(-4).join(' ')}</span>
              )}
            </div>
          </div>

          {/* Coach Speech Bubble + Compact Action Buttons */}
          <div className="rounded-lg bg-[#262522] p-3.5 shadow-lg">
            <div className="flex items-start gap-3">
              <CoachAvatar size={48} />
              <div className="relative flex-1 rounded-xl bg-white px-3.5 py-2.5 text-[#262522] shadow-sm">
                <span
                  className="absolute -left-2 top-4 h-0 w-0 border-y-[6px] border-r-[8px] border-y-transparent border-r-white"
                  aria-hidden="true"
                />
                <div className="text-[13px] font-extrabold">{coachHeadline}</div>
                <p className="mt-0.5 text-xs leading-snug text-[#4b4946]">{coachBody}</p>
              </div>
            </div>

            {/* Solved Banner for Daily Puzzle or Lesson */}
            {((boardMode === 'daily' && dailySolvedState === 'solved') ||
              (boardMode === 'lesson' && lessonCompleted)) && (
              <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-md bg-[#81b64c]/15 p-2.5 ring-1 ring-[#81b64c]/40">
                <button
                  type="button"
                  onClick={() => startAdaptiveSparring()}
                  className="btn-chess-green flex items-center gap-1.5 rounded px-3 py-1.5 text-xs"
                >
                  <Swords className="h-3.5 w-3.5" /> Seguir jugando vs Bot {effectiveBotElo}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (boardMode === 'daily') goToNextDaily();
                    else {
                      const idx = KID_KIA_LESSONS.findIndex((l) => l.id === activeLesson.id);
                      startLesson(KID_KIA_LESSONS[(idx + 1) % KID_KIA_LESSONS.length]);
                    }
                  }}
                  className="btn-chess-dark flex items-center gap-1 rounded px-3 py-1.5 text-xs"
                >
                  Siguiente <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {boardMode !== 'record' && (
              <div className="mt-3 grid grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={handleShowHint}
                  className="btn-chess-green flex items-center justify-center gap-1 rounded-md py-2 text-xs"
                >
                  <Lightbulb className="h-3.5 w-3.5" /> Pista
                </button>

                {boardMode === 'spar' ? (
                  <button
                    type="button"
                    disabled={sparThinking}
                    onClick={() => {
                      chess.undo();
                      chess.undo();
                      setFen(chess.fen());
                    }}
                    className="btn-chess-dark flex items-center justify-center gap-1 rounded-md py-2 text-xs"
                  >
                    <Undo2 className="h-3.5 w-3.5" /> Undo
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleRevealMove}
                    className="btn-chess-dark flex items-center justify-center gap-1 rounded-md py-2 text-xs"
                  >
                    <Eye className="h-3.5 w-3.5" /> Ver
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => startAdaptiveSparring()}
                  className="btn-chess-dark flex items-center justify-center gap-1 rounded-md py-2 text-xs"
                  title={`Jugar esta posición contra Bot ~${effectiveBotElo} Elo`}
                >
                  <Swords className="h-3.5 w-3.5 text-[#81b64c]" /> Bot {effectiveBotElo}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (boardMode === 'daily' && activeDaily) loadDailyPuzzleOnBoard(activeDaily);
                    else startLesson(activeLesson);
                  }}
                  className="btn-chess-dark flex items-center justify-center gap-1 rounded-md py-2 text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Reset
                </button>
              </div>
            )}

            <div className="mt-2 flex items-center justify-end">
              <button
                type="button"
                disabled={aiLoading}
                onClick={handleAskAiCoach}
                className="flex items-center gap-1 text-[11px] font-bold text-[#81b64c] hover:underline disabled:opacity-50"
              >
                {aiLoading ? (
                  <>
                    <Loader2 className="h-3 w-3 animate-spin" /> Pensando...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3 w-3" /> Preguntar al Coach IA
                  </>
                )}
              </button>
            </div>

            {(aiReply || aiError) && (
              <div className="mt-2 rounded-md border border-[#383633] bg-[#1e1d1a] p-3 text-xs">
                {aiError ? (
                  <button
                    type="button"
                    onClick={() => window.dispatchEvent(new Event('open-coach-settings'))}
                    className="flex items-center gap-1 text-[#f0c15c] underline"
                  >
                    <KeyRound className="h-3.5 w-3.5" /> {aiError}
                  </button>
                ) : (
                  <div className="max-h-40 space-y-1 overflow-y-auto pr-1">
                    {renderCoachText(aiReply)}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT: VISUAL CARDS PANEL (6/12) */}
        <div className="lg:col-span-6">
          {/* TAB 1: 5 DAILY KID + 5 DAILY KIA PUZZLES */}
          {activeTab === 'daily' && (
            <div className="space-y-4 rounded-lg bg-[#262522] p-4 shadow-md">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-black text-white">
                    Reto Diario: 5 KID + 5 KIA (~{effectiveBotElo} Elo)
                  </h2>
                  <p className="text-[11px] text-[#9d9b98]">
                    Mezcla tus posiciones reales de Chess.com con patrones tácticos de tu nivel.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={dailyLoading}
                  onClick={() => {
                    const nextSeed = dailySeed + 1;
                    setDailySeed(nextSeed);
                    void loadAllData(nextSeed);
                  }}
                  className="btn-chess-dark flex items-center gap-1.5 rounded px-3 py-1.5 text-xs"
                >
                  <RefreshCw className={`h-3.5 w-3.5 text-[#81b64c] ${dailyLoading ? 'animate-spin' : ''}`} />
                  Nuevos 10
                </button>
              </div>

              {dailyLoading ? (
                <div className="py-12 text-center text-xs text-[#9d9b98]">
                  <Loader2 className="mr-1.5 inline h-4 w-4 animate-spin text-[#81b64c]" /> Generando tus 10 retos...
                </div>
              ) : (
                <div className="max-h-[650px] space-y-4 overflow-y-auto pr-1">
                  {/* 5 KID PUZZLES */}
                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs font-black uppercase tracking-wide text-white">
                        ⬛ 5 Puzzles King&apos;s Indian Defense (Negras)
                      </span>
                      <span className="text-xs font-bold text-[#81b64c]">{kidDone}/5</span>
                    </div>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {dailyKid.map((p, i) => {
                        const isSel = boardMode === 'daily' && activeDaily?.id === p.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => loadDailyPuzzleOnBoard(p)}
                            className={`flex items-center gap-3 rounded-lg p-2.5 text-left transition ${
                              isSel
                                ? 'bg-[#363430] ring-2 ring-[#81b64c]'
                                : 'bg-[#312f2c] hover:bg-[#3a3834]'
                            }`}
                          >
                            <div className="w-24 shrink-0">
                              <MiniChessBoard fen={p.fen} orientation="black" />
                            </div>
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-center justify-between gap-1">
                                <span className="rounded bg-[#262522] px-1.5 py-0.5 text-[10px] font-black text-[#e58f2a]">
                                  #{i + 1} · {p.theme}
                                </span>
                                {p.solvedToday && (
                                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#81b64c]" />
                                )}
                              </div>
                              <div className="text-xs font-bold leading-snug text-white">
                                {p.title}
                              </div>
                              <div className="text-[10px] font-semibold text-[#9d9b98]">
                                {p.source === 'personal' ? '★ Tu partida real' : `Nivel ~${p.eloRating}`}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 5 KIA PUZZLES */}
                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs font-black uppercase tracking-wide text-white">
                        ⬜ 5 Puzzles King&apos;s Indian Attack (Blancas)
                      </span>
                      <span className="text-xs font-bold text-[#81b64c]">{kiaDone}/5</span>
                    </div>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {dailyKia.map((p, i) => {
                        const isSel = boardMode === 'daily' && activeDaily?.id === p.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => loadDailyPuzzleOnBoard(p)}
                            className={`flex items-center gap-3 rounded-lg p-2.5 text-left transition ${
                              isSel
                                ? 'bg-[#363430] ring-2 ring-[#81b64c]'
                                : 'bg-[#312f2c] hover:bg-[#3a3834]'
                            }`}
                          >
                            <div className="w-24 shrink-0">
                              <MiniChessBoard fen={p.fen} orientation="white" />
                            </div>
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-center justify-between gap-1">
                                <span className="rounded bg-[#262522] px-1.5 py-0.5 text-[10px] font-black text-[#7ec2e3]">
                                  #{i + 1} · {p.theme}
                                </span>
                                {p.solvedToday && (
                                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#81b64c]" />
                                )}
                              </div>
                              <div className="text-xs font-bold leading-snug text-white">
                                {p.title}
                              </div>
                              <div className="text-[10px] font-semibold text-[#9d9b98]">
                                {p.source === 'personal' ? '★ Tu partida real' : `Nivel ~${p.eloRating}`}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: VISUAL INTERACTIVE LESSONS (BIG BOARD PREVIEW ON EVERY CARD — ZERO TEXT WALLS!) */}
          {activeTab === 'lessons' && (
            <div className="rounded-lg bg-[#262522] p-4 shadow-md">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-black text-white">Planes Visuales KID / KIA / Pirc</h2>
                <div className="flex gap-1">
                  {(['ALL', 'KID', 'KIA', 'Pirc'] as const).map((sys) => (
                    <button
                      key={sys}
                      type="button"
                      onClick={() => setSystemFilter(sys)}
                      className={`rounded px-2.5 py-1 text-[11px] font-bold transition ${
                        systemFilter === sys
                          ? 'bg-[#81b64c] text-white'
                          : 'bg-[#312f2c] text-[#9d9b98] hover:text-white'
                      }`}
                    >
                      {sys === 'ALL' ? 'Todas' : sys}
                    </button>
                  ))}
                </div>
              </div>

              <div className="max-h-[650px] grid grid-cols-1 gap-3 overflow-y-auto pr-1 sm:grid-cols-2">
                {filteredLessons.map((lesson) => {
                  const isActive = boardMode === 'lesson' && activeLesson.id === lesson.id;
                  const prog = progress[lesson.id];
                  const done = (prog?.completedCount ?? 0) > 0;
                  const preview = lessonPreviews[lesson.id];

                  return (
                    <button
                      key={lesson.id}
                      type="button"
                      onClick={() => startLesson(lesson)}
                      className={`flex flex-col rounded-lg p-3 text-left transition ${
                        isActive
                          ? 'bg-[#363430] ring-2 ring-[#81b64c]'
                          : 'bg-[#312f2c] hover:bg-[#3a3834]'
                      }`}
                    >
                      {/* Big Visual Chessboard Preview */}
                      <div className="mb-2.5 w-full">
                        <MiniChessBoard
                          fen={preview?.fen}
                          orientation={lesson.color}
                          arrows={preview?.arrows}
                        />
                      </div>

                      <div className="flex items-center justify-between gap-1.5">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-black ${
                            lesson.system === 'KIA'
                              ? 'bg-[#ebecd0] text-[#262522]'
                              : lesson.system === 'Pirc'
                                ? 'bg-[#3aa6ff]/25 text-[#7ec2e3]'
                                : 'bg-[#1e1d1a] text-white ring-1 ring-[#5c5954]'
                          }`}
                        >
                          {lesson.system} · {lesson.tag}
                        </span>
                        {done ? (
                          <span className="flex items-center gap-0.5 text-[11px] font-bold text-[#81b64c]">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {prog.streak > 0 && (
                              <Flame className="h-3 w-3 text-[#f58220]" />
                            )}
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold text-[#9d9b98]">
                            {lesson.steps.filter((s) => !s.isOpponent).length} pasos
                          </span>
                        )}
                      </div>

                      <div className="mt-1.5 text-xs font-bold leading-snug text-white">
                        {lesson.shortTitle}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 3: OPPONENT SCOUT WITH BIG VISUAL BOARDS + ADAPTIVE BOT */}
          {activeTab === 'scout' && (
            <div className="rounded-lg bg-[#262522] p-4 shadow-md">
              <div className="mb-3">
                <h2 className="text-sm font-black text-white">
                  Setups de tus rivales de Chess.com (Bot calibrado a {effectiveBotElo} Elo)
                </h2>
                <p className="text-[11px] text-[#9d9b98]">
                  Practica directamente contra las posiciones exactas que más enfrentas.
                </p>
              </div>

              {loadingMeta ? (
                <div className="py-12 text-center text-xs text-[#9d9b98]">
                  <Loader2 className="mr-1.5 inline h-4 w-4 animate-spin text-[#81b64c]" /> Analizando...
                </div>
              ) : opponentScout.length === 0 ? (
                <div className="rounded-md bg-[#1e1d1a] p-6 text-center text-xs text-[#9d9b98]">
                  Sincroniza tu cuenta en{' '}
                  <Link href="/" className="font-bold text-[#81b64c] underline">
                    Overview
                  </Link>
                  .
                </div>
              ) : (
                <div className="max-h-[650px] space-y-3 overflow-y-auto pr-1">
                  {opponentScout.map((item) => (
                    <div
                      key={item.key}
                      className="flex flex-col gap-3 rounded-lg bg-[#312f2c] p-3 sm:flex-row sm:items-center"
                    >
                      <div className="w-32 shrink-0">
                        <MiniChessBoard fen={item.sampleFen} orientation={item.userColor} />
                      </div>

                      <div className="flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <span className="text-xs font-black text-white">{item.label}</span>
                          <span
                            className={`text-xs font-black ${
                              item.winRate >= 55
                                ? 'text-[#81b64c]'
                                : item.winRate <= 45
                                  ? 'text-[#ca3431]'
                                  : 'text-[#f0c15c]'
                            }`}
                          >
                            {item.winRate}% WR ({item.games}g)
                          </span>
                        </div>

                        <p className="text-[11px] leading-snug text-[#d6d5d1]">
                          <strong className="text-[#81b64c]">Plan:</strong> {item.recommendedPlan}
                        </p>

                        <div className="flex items-center justify-between pt-1">
                          <Link
                            href={`/games/${encodeURIComponent(item.sampleGameId)}`}
                            className="text-[11px] font-bold text-[#9d9b98] hover:text-white hover:underline"
                          >
                            Ver partida →
                          </Link>
                          <button
                            type="button"
                            onClick={() =>
                              startAdaptiveSparring({
                                pgn: item.samplePgn,
                                color: item.userColor,
                                title: item.label,
                                plan: item.recommendedPlan,
                              })
                            }
                            className="btn-chess-green flex items-center gap-1 rounded px-3 py-1.5 text-xs"
                          >
                            <Swords className="h-3.5 w-3.5" /> Jugar vs Bot {effectiveBotElo}
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: VISUAL DECISION RULES WITH BIG BOARD IN EVERY CARD */}
          {activeTab === 'rules' && (
            <div className="space-y-3 rounded-lg bg-[#262522] p-4 shadow-md">
              <h2 className="text-sm font-black text-white">Guía Visual Rápida</h2>
              <div className="max-h-[650px] space-y-3 overflow-y-auto pr-1">
                {DECISION_RULES.map((rule) => (
                  <div
                    key={rule.id}
                    className="flex flex-col gap-3 rounded-lg bg-[#312f2c] p-3 sm:flex-row"
                  >
                    <div className="w-36 shrink-0">
                      <MiniChessBoard
                        pgn={rule.demoPgn}
                        orientation={rule.color}
                        arrows={rule.demoArrows}
                      />
                    </div>
                    <div className="flex-1 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-xs font-black text-white">{rule.question}</h3>
                        <button
                          type="button"
                          onClick={() => loadDecisionRuleDemo(rule)}
                          className="btn-chess-dark shrink-0 rounded px-2 py-1 text-[10px]"
                        >
                          Cargar
                        </button>
                      </div>
                      <div className="space-y-1">
                        {rule.rules.map((r, i) => (
                          <div key={i} className="rounded bg-[#262522] px-2.5 py-1.5 text-[11px]">
                            <span className="text-[#9d9b98]">{r.condition}:</span>{' '}
                            <strong className="text-[#81b64c]">{r.action}</strong>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 5: CUSTOM REPERTOIRE LINES */}
          {activeTab === 'custom' && (
            <div className="space-y-3 rounded-lg bg-[#262522] p-4 shadow-md">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-black text-white">Mis Líneas Guardadas</h2>
                <button
                  type="button"
                  onClick={() => {
                    clearAutoTimer();
                    sessionRef.current += 1;
                    setBoardMode('record');
                    setBoardArrows([]);
                    setLastBadge(null);
                    chess.reset();
                    setFen(chess.fen());
                    setBoardResetKey((k) => k + 1);
                    setRecordMoves([]);
                    setHeaderLabel('Grabando línea personalizada');
                    setCoachHeadline('Mueve piezas en el tablero');
                    setCoachBody('Arma tu variante y dale a Guardar.');
                  }}
                  className="btn-chess-green flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-3 py-1.5 text-xs"
                >
                  <Plus className="h-3.5 w-3.5 shrink-0" /> Nueva línea
                </button>
              </div>

              {boardMode === 'record' && (
                <form
                  onSubmit={handleSaveCustomLine}
                  className="space-y-2.5 rounded-lg border border-[#81b64c]/40 bg-[#1e1d1a] p-3"
                >
                  <div className="flex items-center justify-between text-xs font-bold text-[#81b64c]">
                    <span>Jugadas grabadas ({recordMoves.length})</span>
                    <button
                      type="button"
                      onClick={() => {
                        chess.undo();
                        setFen(chess.fen());
                        setRecordMoves(chess.history());
                      }}
                      className="text-[#9d9b98] hover:text-white"
                    >
                      Deshacer
                    </button>
                  </div>
                  <div className="rounded bg-[#262522] p-2 font-mono text-xs text-white">
                    {recordMoves.length > 0
                      ? recordMoves
                          .map((s, i) => (i % 2 === 0 ? `${Math.floor(i / 2) + 1}. ${s}` : s))
                          .join(' ')
                      : 'Mueve en el tablero izquierdo...'}
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <input
                      type="text"
                      required
                      value={customTitle}
                      onChange={(e) => setCustomTitle(e.target.value)}
                      placeholder="Nombre de la línea"
                      className="sm:col-span-2 rounded border border-[#3d3b37] bg-[#262522] px-2.5 py-1.5 text-xs text-white focus:border-[#81b64c] focus:outline-none"
                    />
                    <select
                      value={customSystem}
                      onChange={(e) => {
                        const val = e.target.value as 'KID' | 'KIA' | 'Pirc';
                        setCustomSystem(val);
                        const col = val === 'KIA' ? 'white' : 'black';
                        setCustomColor(col);
                        setOrientation(col);
                      }}
                      className="rounded border border-[#3d3b37] bg-[#262522] px-2 py-1.5 text-xs font-bold text-white"
                    >
                      <option value="KID">KID (Negras)</option>
                      <option value="Pirc">Pirc (Negras)</option>
                      <option value="KIA">KIA (Blancas)</option>
                    </select>
                  </div>
                  <input
                    type="text"
                    value={customNotes}
                    onChange={(e) => setCustomNotes(e.target.value)}
                    placeholder="Idea rápida (opcional)"
                    className="w-full rounded border border-[#3d3b37] bg-[#262522] px-2.5 py-1.5 text-xs text-white focus:border-[#81b64c] focus:outline-none"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setBoardMode('daily')}
                      className="btn-chess-dark rounded px-3 py-1.5 text-xs"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={savingCustom || recordMoves.length === 0}
                      className="btn-chess-green flex items-center gap-1 rounded px-3 py-1.5 text-xs"
                    >
                      <Save className="h-3.5 w-3.5" /> Guardar
                    </button>
                  </div>
                </form>
              )}

              {customLines.length === 0 ? (
                <div className="rounded-md bg-[#1e1d1a] p-6 text-center text-xs text-[#9d9b98]">
                  Pulsa <strong>+ Nueva línea</strong> para guardar tus propias variantes.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {customLines.map((line) => (
                    <div
                      key={line.id}
                      className="flex items-center gap-3 rounded-lg bg-[#312f2c] p-2.5"
                    >
                      <div className="w-24 shrink-0">
                        <MiniChessBoard pgn={line.pgn} orientation={line.color} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-white">{line.title}</div>
                        <div className="mt-0.5 truncate font-mono text-[10px] text-[#9d9b98]">
                          {line.pgn}
                        </div>
                        <div className="mt-2 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => startCustomLineDrill(line)}
                            className="btn-chess-green rounded px-2.5 py-1 text-[11px]"
                          >
                            Entrenar
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCustomLine(line.id)}
                            className="rounded bg-[#262522] p-1 text-[#9d9b98] hover:text-[#ca3431]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

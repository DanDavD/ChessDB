'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { Chessboard } from 'react-chessboard';
import {
  Flag,
  KeyRound,
  Lightbulb,
  Loader2,
  RotateCcw,
  Undo2,
  Volume2,
} from 'lucide-react';
import { EvalBar } from '@/components/EvalBar';
import { CoachAvatar, MoveBadge, PawnAvatar } from '@/components/ChessComUI';
import { renderCoachText } from '@/components/CoachPanel';
import { classifyMove, cpToWinPercent, formatEval, uciToSan } from '@/lib/chess-utils';
import { loadCoachSettings, loadSavedUsername } from '@/lib/coach-storage';
import { getStockfishEngine } from '@/lib/stockfish-client';
import type { MoveClassification } from '@/lib/types';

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
  const [userColor, setUserColor] = useState<'white' | 'black'>('black');
  const [setupId, setSetupId] = useState('pirc');
  const [botDepth, setBotDepth] = useState(8);
  const [moves, setMoves] = useState<CoachMoveEntry[]>([]);
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [thinking, setThinking] = useState(false);

  const [evalCp, setEvalCp] = useState(20);
  const [evalMate, setEvalMate] = useState<number | null>(null);
  const [hintMove, setHintMove] = useState<{ uci: string; san: string } | null>(null);
  const [bubbles, setBubbles] = useState<string[]>([
    "Let's practice your repertoire! Play a move and I'll give you live feedback on every turn.",
  ]);
  const [activeUser, setActiveUser] = useState('SeriousDaniel');

  // Optional AI Coach deep explanation
  const [aiLoading, setAiLoading] = useState(false);
  const [aiReply, setAiReply] = useState('');
  const [aiError, setAiError] = useState('');
  const sessionRef = useRef(0);

  useEffect(() => {
    const saved = loadSavedUsername();
    if (saved) setActiveUser(saved);
    startNewGame('pirc', 'black');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function triggerBotReply(currentFen: string, currentEvalBefore: number, sessionId: number) {
    const c = new Chess(currentFen);
    if (c.isGameOver()) {
      setBubbles((prev) => [
        c.isCheckmate() ? 'Checkmate! Good game!' : 'Game ended in a draw.',
        ...prev.slice(0, 1),
      ]);
      return;
    }

    setThinking(true);
    try {
      const ev = await getStockfishEngine().evaluate(currentFen, botDepth);
      if (sessionId !== sessionRef.current) return;
      setEvalCp(ev.cp);
      setEvalMate(ev.mate);

      // Classify the user's previous move!
      const whiteWinBefore = cpToWinPercent(currentEvalBefore, null);
      const whiteWinAfter = cpToWinPercent(ev.cp, ev.mate);
      const userWinBefore = userColor === 'white' ? whiteWinBefore : 100 - whiteWinBefore;
      const userWinAfter = userColor === 'white' ? whiteWinAfter : 100 - whiteWinAfter;
      const winLoss = Math.max(0, userWinBefore - userWinAfter);
      const userCpBefore = userColor === 'white' ? currentEvalBefore : -currentEvalBefore;
      const userCpAfter = userColor === 'white' ? ev.cp : -ev.cp;
      const cpLoss = Math.max(0, Math.round(userCpBefore - userCpAfter));

      const cls = classifyMove({ isBook: false, isBest: winLoss <= 1.2, winPctLoss: winLoss, cpLoss });
      setMoves((prev) => {
        if (prev.length === 0) return prev;
        const copy = [...prev];
        copy[copy.length - 1] = { ...copy[copy.length - 1], classification: cls };
        return copy;
      });

      const coachComment =
        cls === 'blunder'
          ? `Watch out! That dropped ${(cpLoss / 100).toFixed(1)} pawns — hit Takeback or click the green bulb for a hint!`
          : cls === 'mistake'
            ? `Careful — that's a mistake (-${(cpLoss / 100).toFixed(1)}). Check your opponent's threats first!`
            : cls === 'inaccuracy'
              ? `Playable, though slightly inaccurate. Look for more active piece development.`
              : cls === 'best'
                ? `Great move! That keeps your position rock solid.`
                : `Nice, your pieces are developing smoothly!`;

      // Play Stockfish reply safely
      if (ev.bestMove && ev.bestMove.length >= 4 && sessionId === sessionRef.current) {
        try {
          const reply = chess.move({
            from: ev.bestMove.slice(0, 2),
            to: ev.bestMove.slice(2, 4),
            promotion: ev.bestMove.length > 4 ? ev.bestMove[4] : 'q',
          });
          if (reply) {
            setFen(chess.fen());
            setMoves((prev) => [
              ...prev,
              { san: reply.san, uci: `${reply.from}${reply.to}${reply.promotion ?? ''}` },
            ]);
          }
        } catch {
          // ignore stale move if board changed
        }
      }

      setBubbles((prev) => [coachComment, prev[0] || 'Keep developing and watch the center!'].slice(0, 2));
    } finally {
      if (sessionId === sessionRef.current) {
        setThinking(false);
      }
    }
  }

  function startNewGame(targetSetupId: string, colorOverride?: 'white' | 'black') {
    const sessionId = ++sessionRef.current;
    const setup = START_SETUPS.find((s) => s.id === targetSetupId) || START_SETUPS[0];
    const targetColor = colorOverride || setup.defaultColor;
    setSetupId(setup.id);
    setUserColor(targetColor);
    setHintMove(null);
    setAiReply('');
    setAiError('');
    setSelectedSquare(null);
    setThinking(false);

    chess.reset();
    if (setup.pgn) {
      chess.loadPgn(setup.pgn);
    }
    const hist = chess.history({ verbose: true });
    setMoves(
      hist.map((m) => ({
        san: m.san,
        uci: `${m.from}${m.to}${m.promotion ?? ''}`,
      }))
    );
    const startFen = chess.fen();
    setFen(startFen);
    setEvalCp(20);
    setEvalMate(null);
    setBubbles([
      `Loaded ${setup.label}. Your turn as ${targetColor === 'white' ? 'White' : 'Black'} — take your time!`,
    ]);

    // If it's bot's turn immediately, let Stockfish move
    const turnColor = chess.turn() === 'w' ? 'white' : 'black';
    if (turnColor !== targetColor) {
      void (async () => {
        setThinking(true);
        try {
          const ev = await getStockfishEngine().evaluate(startFen, botDepth);
          if (sessionId !== sessionRef.current) return;
          if (ev.bestMove && ev.bestMove.length >= 4) {
            try {
              const reply = chess.move({
                from: ev.bestMove.slice(0, 2),
                to: ev.bestMove.slice(2, 4),
                promotion: ev.bestMove.length > 4 ? ev.bestMove[4] : 'q',
              });
              if (reply) {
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
        } finally {
          if (sessionId === sessionRef.current) {
            setThinking(false);
          }
        }
      })();
    }
  }

  function handleUserMove(from: string, to: string): boolean {
    if (thinking) return false;
    const turnColor = chess.turn() === 'w' ? 'white' : 'black';
    if (turnColor !== userColor) return false;

    const prevEval = evalCp;
    const sessionId = sessionRef.current;
    try {
      const m = chess.move({ from, to, promotion: 'q' });
      if (!m) return false;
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
    // Undo bot move + user move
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
    setBubbles(['Takeback applied! Try a stronger continuation here.']);
  }

  async function handleCoachHint() {
    if (thinking) return;
    setThinking(true);
    try {
      const ev = await getStockfishEngine().evaluate(fen, 12);
      setEvalCp(ev.cp);
      setEvalMate(ev.mate);
      if (ev.bestMove) {
        const san = uciToSan(fen, ev.bestMove) || ev.bestMove;
        setHintMove({ uci: ev.bestMove, san });
        setBubbles((prev) => [
          `Hint: Look closely at ${san} (eval ${formatEval(ev.cp, ev.mate)}).`,
          prev[0] || '',
        ].filter(Boolean));

        // If user has an API key configured, also ask AI Coach why!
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
                question: `Explica brevemente por qué ${san} es una buena jugada en esta posición sin dar demasiado texto.`,
                context: {
                  openingName: START_SETUPS.find((s) => s.id === setupId)?.label,
                  structureTag: setupId.toUpperCase(),
                  userColor,
                  moveNumber: Math.ceil(moves.length / 2) + 1,
                  fen,
                  opponentPrevSan: moves[moves.length - 1]?.san || null,
                  playedSan: '(pensando jugada)',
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

  const arrows = useMemo(() => {
    if (!hintMove || hintMove.uci.length < 4) return [];
    return [
      {
        startSquare: hintMove.uci.slice(0, 2),
        endSquare: hintMove.uci.slice(2, 4),
        color: 'rgba(129, 182, 76, 0.9)',
      },
    ];
  }, [hintMove]);

  const squareStyles = useMemo(() => {
    const styles: Record<string, React.CSSProperties> = {};
    if (lastMove && lastMove.uci.length >= 4) {
      styles[lastMove.uci.slice(0, 2)] = { backgroundColor: 'rgba(245, 246, 130, 0.42)' };
      styles[lastMove.uci.slice(2, 4)] = { backgroundColor: 'rgba(245, 246, 130, 0.58)' };
    }
    if (selectedSquare) {
      styles[selectedSquare] = { backgroundColor: 'rgba(129, 182, 76, 0.55)' };
    }
    return styles;
  }, [lastMove, selectedSquare]);

  const currentSetup = START_SETUPS.find((s) => s.id === setupId) || START_SETUPS[0];

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* LEFT: Chess.com Play Coach Board + EvalBar (7/12 — matches Image 2!) */}
      <div className="space-y-2 lg:col-span-7">
        {/* Opponent Coach Bar */}
        <div className="flex items-center justify-between pl-8 pr-1">
          <div className="flex items-center gap-2.5">
            <CoachAvatar size={34} />
            <div>
              <div className="flex items-center gap-1.5 text-sm font-bold text-white">
                <span>Coach Stockfish</span>
                <span className="text-xs font-normal text-[#9d9b98]">
                  (Depth {botDepth})
                </span>
              </div>
              <div className="text-[11px] text-[#8b8987]">
                {thinking ? 'Thinking...' : 'Sparring Partner'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <select
              value={botDepth}
              onChange={(e) => setBotDepth(Number(e.target.value))}
              className="rounded bg-[#262522] px-2 py-1 text-xs font-bold text-[#d6d5d1]"
            >
              <option value={5}>Club (~1000)</option>
              <option value={8}>Intermediate (~1400)</option>
              <option value={11}>Advanced (~1800)</option>
              <option value={14}>Master (2200+)</option>
            </select>
          </div>
        </div>

        {/* EvalBar + Classic Green Chessboard */}
        <div className="flex items-stretch gap-2">
          <div className="h-[360px] sm:h-[500px] lg:h-[550px]">
            <EvalBar cp={evalCp} mate={evalMate} orientation={userColor} />
          </div>

          <div className="flex-1 max-w-[550px] overflow-hidden rounded-[4px] shadow-2xl">
            <Chessboard
              options={{
                id: 'play-coach-board',
                position: fen,
                boardOrientation: userColor,
                allowDragging: !thinking,
                arrows,
                squareStyles,
                darkSquareStyle: { backgroundColor: '#779556' },
                lightSquareStyle: { backgroundColor: '#ebecd0' },
                squareRenderer: ({ square, children }) => (
                  <div className="relative h-full w-full">
                    {children}
                    {badgeSquare === square && badgeClass && (
                      <div className="pointer-events-none absolute -right-1 -top-1 z-20">
                        <MoveBadge classification={badgeClass} size="board" />
                      </div>
                    )}
                  </div>
                ),
                onPieceDrop: ({ sourceSquare, targetSquare }) => {
                  if (!targetSquare) return false;
                  return handleUserMove(sourceSquare, targetSquare);
                },
                onSquareClick: ({ square }) => {
                  if (thinking) return;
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

      {/* RIGHT: Chess.com Play Coach Panel (5/12 — exact Image 2!) */}
      <div className="flex flex-col overflow-hidden rounded-lg bg-[#262522] shadow-xl lg:col-span-5">
        <div className="flex items-center justify-between border-b border-[#34322e] bg-[#21201d] px-4 py-3">
          <span className="w-5" />
          <h1 className="text-sm font-black text-white">Play Coach</h1>
          <Volume2 className="h-4 w-4 text-[#9d9b98]" />
        </div>

        {/* Coach Avatar + Stacked White Speech Bubbles (exact Image 2!) */}
        <div className="p-4">
          <div className="flex items-start gap-3">
            <CoachAvatar size={64} />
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
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#81b64c]" /> Asking AI Coach...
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
                <div className="max-h-36 space-y-1 overflow-y-auto">{renderCoachText(aiReply)}</div>
              )}
            </div>
          )}
        </div>

        {/* Opening Label Bar */}
        <div className="flex items-center justify-between border-y border-[#34322e] bg-[#21201d] px-4 py-2 text-xs">
          <span className="font-bold text-[#d6d5d1]">{currentSetup.label}</span>
          <span className="font-mono text-[#9d9b98]">{formatEval(evalCp, evalMate)}</span>
        </div>

        {/* 2-Column Move List */}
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
                    {w?.classification && <MoveBadge classification={w.classification} size="xs" />}
                    {w?.san || ''}
                  </span>
                  <span className="col-span-5 flex items-center gap-1.5 text-white">
                    {b?.classification && <MoveBadge classification={b.classification} size="xs" />}
                    {b?.san || ''}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom 3-Button Chess.com Play Coach Action Bar (exact Image 2: [🏳️] [💡 Green] [↩]) */}
        <div className="mt-auto border-t border-[#34322e] bg-[#262522] p-3">
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => startNewGame(setupId, userColor)}
              className="btn-chess-dark flex items-center justify-center gap-1.5 rounded-md py-3 text-xs"
              title="Restart game"
            >
              <Flag className="h-4 w-4" />
            </button>

            <button
              type="button"
              disabled={thinking}
              onClick={handleCoachHint}
              className="btn-chess-green flex items-center justify-center gap-1.5 rounded-md py-3 text-xs"
              title="Get Coach Hint"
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
              title="Takeback"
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
              <RotateCcw className="h-3.5 w-3.5" /> Play as{' '}
              {userColor === 'white' ? 'Black' : 'White'}
            </button>
            <span>Stockfish 19 Live</span>
          </div>
        </div>
      </div>
    </div>
  );
}

'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  FlaskConical,
  KeyRound,
  Loader2,
  Maximize2,
  MessageSquare,
  Minimize2,
  Play,
  Send,
  Sparkles,
  Swords,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import { loadCoachSettings } from '@/lib/coach-storage';
import { CoachAvatar } from './ChessComUI';
import { MiniChessBoard } from './MiniChessBoard';
import { renderCoachText } from './CoachPanel';
import type {
  PersistedChatTurn,
  VerifiedCoachDemo,
  WhatIfLineContext,
} from '@/lib/coach-chat';

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  demos?: VerifiedCoachDemo[];
  whatIfLine?: string | null;
}

interface CoachHistoryResponse {
  threadKey?: string;
  turns?: PersistedChatTurn[];
  error?: string;
}

interface CoachReplyResponse {
  ok?: boolean;
  reply?: string;
  demos?: VerifiedCoachDemo[];
  error?: string;
}

export interface InteractiveCoachChatProps {
  /** Persistent conversation thread identifier backed by /api/coach/history */
  threadKey: string;
  username?: string;
  context: Record<string, unknown>;
  bestMoveSan?: string | null;
  activeDemoId?: string | null;
  onSelectDemo: (demo: VerifiedCoachDemo) => void;
  /** Optional external trigger counter (e.g. clicking the top "Explain Visually" button) */
  autoExplainTrigger?: number;
  /** Optional external trigger counter (e.g. clicking "Ask Coach" on the What-If Sandbox banner) */
  autoAskWhatIfTrigger?: number;
  /** Expanded spacious layout for full-height Coach Studio mode */
  expanded?: boolean;
  /** Optional callback to toggle between compact and expanded modes */
  onToggleExpand?: () => void;
  /** Active What-If Sandbox line being explored on the board */
  whatIfLine?: WhatIfLineContext | null;
  /** True while Stockfish is evaluating the latest sandbox move */
  whatIfLoading?: boolean;
  /** Optional callback to clear/exit the active What-If Sandbox line */
  onClearWhatIf?: () => void;
}

function mapPersistedTurn(turn: PersistedChatTurn): ChatTurn {
  return {
    id: `db-${turn.id}`,
    role: turn.role,
    content: turn.content,
    demos: turn.demos,
    whatIfLine: turn.whatIfLine,
  };
}

export function InteractiveCoachChat({
  threadKey,
  username,
  context,
  bestMoveSan,
  activeDemoId,
  onSelectDemo,
  autoExplainTrigger = 0,
  autoAskWhatIfTrigger = 0,
  expanded = false,
  onToggleExpand,
  whatIfLine = null,
  whatIfLoading = false,
  onClearWhatIf,
}: InteractiveCoachChatProps) {
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [loadedThreadKey, setLoadedThreadKey] = useState('');
  const [clearing, setClearing] = useState(false);
  const [input, setInput] = useState('');
  const [loadingThreadKey, setLoadingThreadKey] = useState<string | null>(null);
  const [error, setError] = useState('');

  const trimmedThreadKey = threadKey.trim();
  const activeKey = trimmedThreadKey || '__ephemeral__';
  const loading = loadingThreadKey === activeKey;
  const historyLoading = Boolean(trimmedThreadKey) && loadedThreadKey !== trimmedThreadKey;
  const visibleTurns = useMemo(
    () => (trimmedThreadKey && loadedThreadKey === trimmedThreadKey ? turns : []),
    [trimmedThreadKey, loadedThreadKey, turns]
  );

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const lastExplainTriggerRef = useRef(autoExplainTrigger);
  const lastWhatIfTriggerRef = useRef(autoAskWhatIfTrigger);
  const activeThreadRef = useRef(trimmedThreadKey);

  // Load persisted thread history on mount and whenever threadKey changes
  useEffect(() => {
    activeThreadRef.current = trimmedThreadKey;
    if (!trimmedThreadKey) {
      return;
    }

    const controller = new AbortController();
    let cancelled = false;

    fetch(`/api/coach/history?threadKey=${encodeURIComponent(trimmedThreadKey)}`, {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (res) => {
        const data: CoachHistoryResponse = await res.json();
        if (cancelled) return;
        setError('');
        if (res.ok && Array.isArray(data.turns)) {
          setTurns(data.turns.map(mapPersistedTurn));
        } else {
          setTurns([]);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setTurns([]);
      })
      .finally(() => {
        if (!cancelled) {
          setLoadedThreadKey(trimmedThreadKey);
        }
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [trimmedThreadKey]);

  // Keep chat scrolled to newest turn
  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: 'smooth',
    });
  }, [visibleTurns.length, loading]);

  const sendQuestion = useCallback(
    async (questionText: string) => {
      const q = questionText.trim();
      if (!q || loading || historyLoading) return;

      const requestThreadKey = threadKey.trim();
      const requestKey = requestThreadKey || '__ephemeral__';
      setLoadingThreadKey(requestKey);
      setError('');
      setInput('');

      const activeWhatIfMoves =
        whatIfLine && whatIfLine.movesSan.length > 0 ? whatIfLine.movesSan.join(' ') : null;

      const userTurn: ChatTurn = {
        id: `u-${Date.now()}`,
        role: 'user',
        content: q,
        whatIfLine: activeWhatIfMoves,
      };
      const priorMessages = visibleTurns.slice(-20).map((t) => ({
        role: t.role,
        content: t.content,
      }));
      setTurns((prev) => [...prev, userTurn]);

      try {
        const settings = loadCoachSettings();
        const res = await fetch('/api/coach', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            provider: settings.provider,
            apiKey: settings.apiKey,
            model: settings.model,
            mode: 'interactive_chat',
            question: q,
            messages: priorMessages,
            threadKey: requestThreadKey || undefined,
            username: username || undefined,
            context: {
              ...context,
              whatIfLine: whatIfLine ?? undefined,
            },
          }),
        });
        const data: CoachReplyResponse = await res.json();

        // Discard stale response if user switched to a different thread mid-flight
        if (activeThreadRef.current.trim() !== requestThreadKey) return;

        if (!res.ok) {
          setError(data.error || 'Could not reach Coach Levy AI.');
          return;
        }

        const demos: VerifiedCoachDemo[] = Array.isArray(data.demos) ? data.demos : [];
        const assistantTurn: ChatTurn = {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: data.reply || '',
          demos,
          whatIfLine: activeWhatIfMoves,
        };
        setTurns((prev) => [...prev, assistantTurn]);

        if (demos[0]) {
          onSelectDemo(demos[0]);
        }
      } catch (err: unknown) {
        if (activeThreadRef.current.trim() !== requestThreadKey) return;
        setError(err instanceof Error ? err.message : 'Network error');
      } finally {
        setLoadingThreadKey((cur) => (cur === requestKey ? null : cur));
      }
    },
    [loading, historyLoading, threadKey, whatIfLine, visibleTurns, username, context, onSelectDemo]
  );

  // Keep latest sendQuestion ref for external trigger effects without stale closures
  const sendQuestionRef = useRef(sendQuestion);
  useEffect(() => {
    sendQuestionRef.current = sendQuestion;
  }, [sendQuestion]);

  // External trigger from "Explain Visually" button
  useEffect(() => {
    if (autoExplainTrigger > lastExplainTriggerRef.current) {
      lastExplainTriggerRef.current = autoExplainTrigger;
      const defaultPrompt = bestMoveSan
        ? `Why was ${bestMoveSan} better here? Show me the main idea step by step on the board!`
        : 'Explain this position visually and show me the best plan step by step on the board!';
      void sendQuestionRef.current(defaultPrompt);
    }
  }, [autoExplainTrigger, bestMoveSan]);

  // External trigger from "Ask Coach" on the board's What-If Sandbox banner
  useEffect(() => {
    if (autoAskWhatIfTrigger > lastWhatIfTriggerRef.current) {
      lastWhatIfTriggerRef.current = autoAskWhatIfTrigger;
      const lineStr =
        whatIfLine && whatIfLine.movesSan.length > 0 ? whatIfLine.movesSan.join(' ') : '';
      const prompt = lineStr
        ? `Evaluate my What-If line (${lineStr}). Is this idea sound or is there a refutation? Show the continuation or refutation step by step on the board.`
        : 'Evaluate this sandbox position and show me the strongest plan step by step on the board.';
      void sendQuestionRef.current(prompt);
    }
  }, [autoAskWhatIfTrigger, whatIfLine]);

  async function handleClearChat() {
    const trimmedKey = threadKey.trim();
    if (!trimmedKey || clearing || loading) return;
    setClearing(true);
    setError('');
    try {
      const res = await fetch(
        `/api/coach/history?threadKey=${encodeURIComponent(trimmedKey)}`,
        { method: 'DELETE' }
      );
      if (res.ok) {
        setTurns([]);
      } else {
        setError('Could not clear saved chat history.');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Network error');
    } finally {
      setClearing(false);
    }
  }

  function handleAskWhatIfLine() {
    if (!whatIfLine || whatIfLine.movesSan.length === 0) return;
    const lineStr = whatIfLine.movesSan.join(' ');
    const prompt = `Evaluate my What-If line (${lineStr}). Is this idea sound or does the opponent have a refutation? Show the continuation or refutation step by step on the board.`;
    void sendQuestion(prompt);
  }

  const quickPrompts = [
    {
      label: bestMoveSan ? `Why ${bestMoveSan}?` : 'Best plan?',
      prompt: bestMoveSan
        ? `Why is ${bestMoveSan} better here? Show me the line step by step on the board.`
        : 'What is the best plan here? Show me step by step on the board.',
      icon: Sparkles,
    },
    {
      label: 'When NOT to do it?',
      prompt: bestMoveSan
        ? `In what kind of position should I NOT play ${bestMoveSan}? Show me a counter-example board step by step where the opponent punishes it!`
        : 'Show me a counter-example board of when this idea fails and gets punished!',
      icon: AlertTriangle,
    },
    {
      label: 'Enemy threats?',
      prompt:
        'Show me step by step on the board what the opponent is threatening and how I should react.',
      icon: Swords,
    },
    {
      label: 'Attack plan',
      prompt:
        'Show me the overall middlegame attack plan from this exact position on the board with arrows!',
      icon: Target,
    },
  ];

  const hasActiveWhatIf = Boolean(whatIfLine && whatIfLine.movesSan.length > 0);
  const showThreadArea = expanded || visibleTurns.length > 0 || loading || error || historyLoading;

  return (
    <div
      className={`flex flex-col rounded-md border border-[#383633] bg-[#1e1d1a] ${
        expanded ? 'flex-1 min-h-0' : ''
      }`}
    >
      {/* Sleek Compact Studio Header Bar */}
      <div className="flex items-center justify-between gap-2 border-b border-[#312f2c] bg-[#21201d] px-2.5 py-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <MessageSquare className="h-3.5 w-3.5 shrink-0 text-[#81b64c]" />
          <span className="truncate text-[11px] font-black text-white">Coach Levy Studio</span>
          {visibleTurns.length > 0 && (
            <span className="rounded-full bg-[#312f2c] px-1.5 py-0.5 text-[10px] font-bold text-[#d6d5d1]">
              {visibleTurns.length}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {onToggleExpand && (
            <button
              type="button"
              onClick={onToggleExpand}
              className="flex items-center gap-1 rounded bg-[#2c2a27] px-1.5 py-1 text-[10px] font-bold text-[#c3c2be] transition hover:bg-[#3a3834] hover:text-white"
              title={expanded ? 'Compact view' : 'Expand Coach Studio'}
            >
              {expanded ? (
                <>
                  <Minimize2 className="h-3 w-3" />
                  <span className="hidden sm:inline">Compact</span>
                </>
              ) : (
                <>
                  <Maximize2 className="h-3 w-3" />
                  <span className="hidden sm:inline">Expand</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            disabled={clearing || loading || visibleTurns.length === 0}
            onClick={() => void handleClearChat()}
            className="flex items-center gap-1 rounded bg-[#2c2a27] px-1.5 py-1 text-[10px] font-bold text-[#9d9b98] transition hover:bg-[#3a3834] hover:text-[#f5b0ae] disabled:opacity-40"
            title="Clear Chat History"
          >
            {clearing ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Trash2 className="h-3 w-3" />
            )}
            <span className="hidden sm:inline">Clear Chat</span>
          </button>
        </div>
      </div>

      {/* Quick Visual Question Chips */}
      <div className="flex flex-wrap gap-1.5 border-b border-[#312f2c] p-2">
        {quickPrompts.map(({ label, prompt, icon: Icon }) => (
          <button
            key={label}
            type="button"
            disabled={loading || historyLoading}
            onClick={() => void sendQuestion(prompt)}
            className="flex items-center gap-1 rounded bg-[#2c2a27] px-2 py-1 text-[11px] font-bold text-[#d6d5d1] transition hover:bg-[#3a3834] hover:text-white disabled:opacity-40"
          >
            <Icon className="h-3 w-3 text-[#81b64c]" />
            {label}
          </button>
        ))}
      </div>

      {/* Chat Thread */}
      {showThreadArea && (
        <div
          ref={scrollRef}
          className={`space-y-2.5 overflow-y-auto ${
            expanded ? 'min-h-[360px] max-h-[520px] flex-1 p-3' : 'max-h-60 p-2.5'
          }`}
        >
          {historyLoading && visibleTurns.length === 0 && (
            <div className="flex items-center gap-2 py-4 text-xs text-[#9d9b98]">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#81b64c]" />
              <span>Loading saved conversation...</span>
            </div>
          )}

          {!historyLoading && visibleTurns.length === 0 && !loading && !error && expanded && (
            <div className="flex items-start gap-2.5 rounded-lg bg-[#262522] p-3 text-xs text-[#d6d5d1]">
              <CoachAvatar size={32} />
              <div className="space-y-1">
                <div className="font-bold text-white">Ready to analyze together</div>
                <p className="text-[11px] leading-relaxed text-[#9d9b98]">
                  Ask any question about this position, test a hypothetical line on the board, or
                  tap a quick prompt above. This conversation stays saved as you step through
                  moves.
                </p>
              </div>
            </div>
          )}

          {visibleTurns.map((turn) => (
            <div
              key={turn.id}
              className={`flex gap-2 ${turn.role === 'user' ? 'justify-end' : 'items-start'}`}
            >
              {turn.role === 'assistant' && <CoachAvatar size={28} />}
              <div
                className={`max-w-[90%] space-y-2 rounded-lg px-3 py-2 text-xs ${
                  turn.role === 'user'
                    ? 'bg-[#81b64c]/20 text-white ring-1 ring-[#81b64c]/40'
                    : 'bg-[#262522] text-[#e8e6e3]'
                }`}
              >
                {turn.role === 'user' && turn.whatIfLine && (
                  <div className="inline-flex items-center gap-1 rounded bg-[#3aa6ff]/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#7ec2e3]">
                    <FlaskConical className="h-2.5 w-2.5" />
                    <span>What-If: {turn.whatIfLine}</span>
                  </div>
                )}

                <div className="space-y-1">{renderCoachText(turn.content)}</div>

                {/* Clickable Visual Board Demo Cards */}
                {turn.demos && turn.demos.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    {turn.demos.map((demo) => {
                      const isActive = activeDemoId === demo.id;
                      const previewFen =
                        demo.steps.length > 0
                          ? demo.steps[demo.steps.length - 1].fen
                          : demo.startFen;
                      return (
                        <button
                          key={demo.id}
                          type="button"
                          onClick={() => onSelectDemo(demo)}
                          className={`flex w-full items-center gap-2.5 rounded-md p-2 text-left transition ${
                            isActive
                              ? 'bg-[#363430] ring-2 ring-[#81b64c]'
                              : 'bg-[#312f2c] hover:bg-[#3a3834]'
                          }`}
                        >
                          <div className="w-16 shrink-0">
                            <MiniChessBoard
                              fen={previewFen}
                              orientation={demo.orientation || 'black'}
                              arrows={demo.finalArrows}
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`rounded px-1.5 py-0.5 text-[9px] font-black uppercase ${
                                  demo.kind === 'warning'
                                    ? 'bg-[#ca3431] text-white'
                                    : demo.kind === 'variation'
                                      ? 'bg-[#3aa6ff]/30 text-[#7ec2e3]'
                                      : 'bg-[#81b64c] text-white'
                                }`}
                              >
                                {demo.kind === 'warning'
                                  ? 'When NOT to'
                                  : demo.kind === 'variation'
                                    ? 'What if'
                                    : 'Plan'}
                              </span>
                              <span className="text-[10px] font-bold text-[#9d9b98]">
                                {demo.steps.length} moves
                              </span>
                            </div>
                            <div className="mt-0.5 truncate text-xs font-bold text-white">
                              {demo.title}
                            </div>
                            <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-[#81b64c]">
                              <Play className="h-3 w-3 fill-current" />{' '}
                              {isActive ? 'Showing on board' : 'Show step-by-step on board'}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ))}

          {loading && (
            <div className="flex items-center gap-2 text-xs text-[#9d9b98]">
              <CoachAvatar size={26} />
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#81b64c]" />
              <span>Coach Levy is setting up the board...</span>
            </div>
          )}

          {error && (
            <div className="rounded border border-[#e58f2a]/40 bg-[#e58f2a]/10 p-2.5 text-xs text-[#f6cb8b]">
              <p>{error}</p>
              <button
                type="button"
                onClick={() => window.dispatchEvent(new Event('open-coach-settings'))}
                className="mt-1 inline-flex items-center gap-1 font-bold text-[#f0c15c] underline"
              >
                <KeyRound className="h-3.5 w-3.5" /> Configure API Key
              </button>
            </div>
          )}
        </div>
      )}

      {/* Active What-If Sandbox Strip */}
      {hasActiveWhatIf && whatIfLine && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#312f2c] bg-[#222b33] px-2.5 py-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <span className="inline-flex items-center gap-1 rounded bg-[#3aa6ff]/25 px-1.5 py-0.5 text-[10px] font-black uppercase text-[#7ec2e3]">
              <FlaskConical className="h-3 w-3" /> What-If
            </span>
            <span className="truncate font-mono font-bold text-white max-w-[200px]">
              {whatIfLine.movesSan.join(' ')}
            </span>
            <span className="rounded bg-[#1e1d1a] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#d6d5d1]">
              {whatIfLoading ? 'Evaluating...' : whatIfLine.sfEvalFormatted}
            </span>
            {!whatIfLoading && whatIfLine.sfBestReplySan && (
              <span className="text-[10px] text-[#9d9b98]">
                Best reply:{' '}
                <strong className="font-mono text-[#81b64c]">{whatIfLine.sfBestReplySan}</strong>
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={loading || whatIfLoading}
              onClick={handleAskWhatIfLine}
              className="btn-chess-green flex items-center gap-1 rounded px-2 py-1 text-[10px]"
            >
              <Sparkles className="h-3 w-3" /> Ask about this line
            </button>
            {onClearWhatIf && (
              <button
                type="button"
                onClick={onClearWhatIf}
                className="rounded bg-[#312f2c] p-1 text-[#9d9b98] hover:text-white"
                title="Clear What-If line"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Conversational Follow-up Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendQuestion(input);
        }}
        className="flex gap-1.5 border-t border-[#312f2c] p-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder='Ask Coach Levy anything (e.g. "what if Bxf4?" or "when NOT to play Nh5?")'
          className="flex-1 rounded border border-[#3d3b37] bg-[#262522] px-2.5 py-1.5 text-xs text-white placeholder:text-[#7a7874] focus:border-[#81b64c] focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading || historyLoading || !input.trim()}
          className="btn-chess-green flex items-center gap-1 rounded px-3 py-1.5 text-xs"
          title="Send to Coach Levy"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );
}

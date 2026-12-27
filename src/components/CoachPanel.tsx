'use client';

import { useState } from 'react';
import { KeyRound, Lightbulb, Loader2, Send } from 'lucide-react';
import { loadCoachSettings } from '@/lib/coach-storage';
import { CoachAvatar } from './ChessComUI';

interface CoachPanelProps {
  mode: 'position' | 'study_plan';
  context: Record<string, unknown>;
  headline?: string;
  buttonLabel?: string;
  compact?: boolean;
}

export function renderCoachText(text: string) {
  const lines = text.split('\n');
  return lines.map((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed) return <div key={idx} className="h-1.5" />;

    const parts = trimmed.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return (
          <strong key={i} className="font-bold text-white">
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (part.startsWith('`') && part.endsWith('`')) {
        return (
          <code
            key={i}
            className="rounded bg-[#312f2c] px-1.5 py-0.5 font-mono text-xs text-[#95c95e]"
          >
            {part.slice(1, -1)}
          </code>
        );
      }
      return <span key={i}>{part}</span>;
    });

    if (trimmed.startsWith('### ') || trimmed.startsWith('## ')) {
      return (
        <h4 key={idx} className="mt-2 text-xs font-bold uppercase tracking-wide text-[#95c95e]">
          {trimmed.replace(/^#+\s*/, '')}
        </h4>
      );
    }

    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      return (
        <div key={idx} className="flex gap-2 pl-1 text-xs leading-relaxed text-[#d6d5d1]">
          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#81b64c]" />
          <div>{parts}</div>
        </div>
      );
    }

    return (
      <p key={idx} className="text-xs leading-relaxed text-[#d6d5d1]">
        {parts}
      </p>
    );
  });
}

export function CoachPanel({
  mode,
  context,
  headline = 'Ask your AI Coach for a personalized breakdown',
  buttonLabel = 'Explain',
  compact = false,
}: CoachPanelProps) {
  const [loading, setLoading] = useState(false);
  const [reply, setReply] = useState('');
  const [error, setError] = useState('');
  const [question, setQuestion] = useState('');

  async function askCoach(customQuestion?: string) {
    setLoading(true);
    setError('');
    try {
      const settings = loadCoachSettings();
      const res = await fetch('/api/coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: settings.provider,
          apiKey: settings.apiKey,
          model: settings.model,
          mode,
          question: customQuestion || question || undefined,
          context,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'No se pudo consultar al Coach IA.');
      } else {
        setReply(data.reply || '');
        if (customQuestion) setQuestion('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error de red');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="rounded-lg bg-[#262522] p-4">
      <div className="flex items-start gap-3">
        <CoachAvatar size={compact ? 48 : 56} />
        {/* Chess.com Iconic White Speech Bubble */}
        <div className="relative flex-1 rounded-xl bg-white px-3.5 py-2.5 text-[#262522] shadow-sm">
          <span
            className="absolute -left-2 top-4 h-0 w-0 border-y-[6px] border-r-[8px] border-y-transparent border-r-white"
            aria-hidden="true"
          />
          <p className="text-[13px] font-bold leading-snug">{headline}</p>
          <p className="mt-0.5 text-[11px] text-[#5e5c59]">
            Coach Levy · Analyzing with Stockfish 19 &amp; your personal KID/KIA memory.
          </p>
        </div>
      </div>

      <div className="mt-3 flex gap-2">
        <button
          type="button"
          disabled={loading}
          onClick={() => askCoach()}
          className="btn-chess-dark flex items-center justify-center gap-1.5 rounded-md px-3.5 py-2 text-xs"
        >
          {loading ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Thinking...
            </>
          ) : (
            <>
              <Lightbulb className="h-3.5 w-3.5 text-[#f0c15c]" /> {buttonLabel}
            </>
          )}
        </button>

        <div className="flex flex-1 gap-1.5">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !loading) askCoach(question);
            }}
            placeholder="Pregunta algo al Coach..."
            className="flex-1 rounded-md border border-[#3d3b37] bg-[#1e1d1a] px-2.5 py-1.5 text-xs text-white placeholder:text-[#7a7874] focus:border-[#81b64c] focus:outline-none"
          />
          <button
            type="button"
            disabled={loading || !question.trim()}
            onClick={() => askCoach(question)}
            className="btn-chess-dark rounded-md px-2.5 text-[#d6d5d1]"
            title="Enviar"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {error && (
        <div className="mt-3 rounded-md border border-[#e58f2a]/40 bg-[#e58f2a]/10 p-3 text-xs text-[#f6cb8b]">
          <p>{error}</p>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event('open-coach-settings'))}
            className="mt-1.5 inline-flex items-center gap-1 font-bold text-[#f0c15c] underline"
          >
            <KeyRound className="h-3.5 w-3.5" /> Configurar API Key
          </button>
        </div>
      )}

      {reply && (
        <div className="mt-3 space-y-1.5 rounded-md bg-[#1e1d1a] p-3.5 border border-[#383633]">
          {renderCoachText(reply)}
        </div>
      )}
    </div>
  );
}

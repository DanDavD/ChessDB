'use client';

import { useState } from 'react';
import { Bot, KeyRound, Loader2, Send, Sparkles } from 'lucide-react';
import { loadCoachSettings } from '@/lib/coach-storage';

interface CoachPanelProps {
  mode: 'position' | 'study_plan';
  context: Record<string, unknown>;
  title?: string;
  buttonLabel?: string;
}

function renderFormattedText(text: string) {
  const lines = text.split('\n');
  return lines.map((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed) return <div key={idx} className="h-2" />;

    const parts = trimmed.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return (
          <strong key={i} className="font-semibold text-white">
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (part.startsWith('`') && part.endsWith('`')) {
        return (
          <code
            key={i}
            className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-xs text-emerald-300"
          >
            {part.slice(1, -1)}
          </code>
        );
      }
      return <span key={i}>{part}</span>;
    });

    if (trimmed.startsWith('### ') || trimmed.startsWith('## ')) {
      return (
        <h4 key={idx} className="mt-2 text-sm font-semibold text-emerald-300">
          {trimmed.replace(/^#+\s*/, '')}
        </h4>
      );
    }

    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      return (
        <div key={idx} className="flex gap-2 pl-1 text-xs leading-relaxed text-slate-300">
          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
          <div>{parts.slice(0).map((p, i) => (i === 0 && typeof p === 'object' ? p : p))}</div>
        </div>
      );
    }

    return (
      <p key={idx} className="text-xs leading-relaxed text-slate-300">
        {parts}
      </p>
    );
  });
}

export function CoachPanel({
  mode,
  context,
  title = 'Coach IA Personal',
  buttonLabel = 'Explicar esta posición con el Coach IA',
}: CoachPanelProps) {
  const [loading, setLoading] = useState(false);
  const [reply, setReply] = useState<string>('');
  const [error, setError] = useState<string>('');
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
    <div className="rounded-xl border border-slate-800 bg-[#141922] p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
            <Bot className="h-4 w-4" />
          </div>
          <h3 className="text-sm font-semibold text-white">{title}</h3>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => askCoach()}
          className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
        >
          {loading ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Pensando...
            </>
          ) : (
            <>
              <Sparkles className="h-3.5 w-3.5" /> {buttonLabel}
            </>
          )}
        </button>
      </div>

      <div className="mb-3 flex gap-2">
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !loading) askCoach(question);
          }}
          placeholder="Pregunta específica (ej: ¿por qué no puedo jugar e5 aquí?)"
          className="flex-1 rounded-lg border border-slate-800 bg-slate-900/90 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
        />
        <button
          type="button"
          disabled={loading || !question.trim()}
          onClick={() => askCoach(question)}
          className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 text-slate-200 transition hover:bg-slate-700 disabled:opacity-40"
          title="Enviar pregunta"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
          <p>{error}</p>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event('open-coach-settings'))}
            className="mt-2 inline-flex items-center gap-1.5 font-semibold text-amber-300 underline underline-offset-2 hover:text-amber-200"
          >
            <KeyRound className="h-3.5 w-3.5" /> Abrir configuración de API Key
          </button>
        </div>
      )}

      {reply ? (
        <div className="space-y-1.5 rounded-lg border border-slate-800/80 bg-slate-950/60 p-3.5">
          {renderFormattedText(reply)}
        </div>
      ) : (
        !error && (
          <p className="text-xs text-slate-500">
            El Coach combina tu posición real, la evaluación de Stockfish 19 y tus patrones de apertura (KID / KIA) para explicarte el plan en español.
          </p>
        )
      )}
    </div>
  );
}

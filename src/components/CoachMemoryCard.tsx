'use client';

import { Brain, CheckCircle2, Flame, Swords } from 'lucide-react';
import type { CoachMemoryItem } from '@/lib/player-memory';

interface CoachMemoryCardProps {
  weaknesses: CoachMemoryItem[];
  strengths: CoachMemoryItem[];
  onTrainTopic?: (topic: CoachMemoryItem) => void;
}

export function CoachMemoryCard({ weaknesses, strengths, onTrainTopic }: CoachMemoryCardProps) {
  return (
    <div className="space-y-3 rounded-lg bg-[#1e1d1a] p-3.5 border border-[#383633]">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Brain className="h-4 w-4 text-[#81b64c]" />
          <h3 className="text-xs font-black uppercase tracking-wide text-white">
            Memoria Adaptativa del Coach
          </h3>
        </div>
        <span className="rounded bg-[#81b64c]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#95c95e]">
          Aprende de tus partidas
        </span>
      </div>

      {weaknesses.length > 0 ? (
        <div className="space-y-1.5">
          <div className="text-[11px] font-bold text-[#e58f2a]">
            Qué recuerda que más te cuesta hoy:
          </div>
          {weaknesses.slice(0, 4).map((w) => (
            <div
              key={w.topicKey}
              className="flex items-center justify-between gap-2 rounded-md bg-[#262522] px-2.5 py-2"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-xs font-bold text-white">{w.topicLabel}</span>
                  <span className="shrink-0 font-mono text-[10px] font-black text-[#e58f2a]">
                    {w.weaknessScore}%
                  </span>
                </div>
                <div className="mt-0.5 text-[10px] text-[#9d9b98]">{w.lastNote}</div>
              </div>
              {onTrainTopic && (
                <button
                  type="button"
                  onClick={() => onTrainTopic(w)}
                  className="btn-chess-green flex shrink-0 items-center gap-1 rounded px-2 py-1 text-[10px]"
                >
                  <Swords className="h-3 w-3" /> Practicar
                </button>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-[#9d9b98]">
          Juega rondas en el simulador o analiza partidas para construir tu memoria adaptativa.
        </p>
      )}

      {strengths.length > 0 && (
        <div className="pt-1">
          <div className="mb-1 flex items-center gap-1 text-[11px] font-bold text-[#81b64c]">
            <CheckCircle2 className="h-3.5 w-3.5" /> Tus fortalezas recordadas:
          </div>
          <div className="flex flex-wrap gap-1.5">
            {strengths.slice(0, 3).map((s) => (
              <span
                key={s.topicKey}
                className="inline-flex items-center gap-1 rounded bg-[#262522] px-2 py-1 text-[10px] font-bold text-[#c9e8a8]"
              >
                <Flame className="h-3 w-3 text-[#81b64c]" />
                {s.topicLabel} ({s.masteryScore}%)
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

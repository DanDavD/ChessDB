'use client';

import { cpToWinPercent, formatEval } from '@/lib/chess-utils';

interface EvalBarProps {
  cp: number;
  mate?: number | null;
  orientation?: 'white' | 'black';
}

export function EvalBar({ cp, mate = null, orientation = 'white' }: EvalBarProps) {
  const whitePct = cpToWinPercent(cp, mate);
  const clampedPct = Math.max(4, Math.min(96, whitePct));
  const label = formatEval(cp, mate);
  const whiteWinning = mate !== null ? mate > 0 : cp >= 0;

  return (
    <div className="relative flex h-full w-7 shrink-0 flex-col overflow-hidden rounded-lg border border-slate-700/80 bg-slate-900 select-none">
      {orientation === 'white' ? (
        <>
          <div
            className="w-full bg-slate-800 transition-all duration-300"
            style={{ height: `${100 - clampedPct}%` }}
          />
          <div
            className="w-full bg-slate-100 transition-all duration-300"
            style={{ height: `${clampedPct}%` }}
          />
        </>
      ) : (
        <>
          <div
            className="w-full bg-slate-100 transition-all duration-300"
            style={{ height: `${clampedPct}%` }}
          />
          <div
            className="w-full bg-slate-800 transition-all duration-300"
            style={{ height: `${100 - clampedPct}%` }}
          />
        </>
      )}

      <span
        className={`absolute left-0 right-0 text-center text-[10px] font-bold leading-none ${
          (orientation === 'white' && whiteWinning) || (orientation === 'black' && !whiteWinning)
            ? 'bottom-1.5'
            : 'top-1.5'
        } ${whiteWinning ? 'text-slate-900' : 'text-slate-100'}`}
      >
        {label}
      </span>
    </div>
  );
}

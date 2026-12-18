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
  const label = formatEval(cp, mate).replace(/^\+/, '');
  const whiteWinning = mate !== null ? mate > 0 : cp >= 0;

  return (
    <div className="relative flex h-full w-6 shrink-0 flex-col overflow-hidden rounded-[3px] bg-[#403d39] select-none">
      {orientation === 'white' ? (
        <>
          <div
            className="w-full bg-[#403d39] transition-all duration-300"
            style={{ height: `${100 - clampedPct}%` }}
          />
          <div
            className="w-full bg-[#ffffff] transition-all duration-300"
            style={{ height: `${clampedPct}%` }}
          />
        </>
      ) : (
        <>
          <div
            className="w-full bg-[#ffffff] transition-all duration-300"
            style={{ height: `${clampedPct}%` }}
          />
          <div
            className="w-full bg-[#403d39] transition-all duration-300"
            style={{ height: `${100 - clampedPct}%` }}
          />
        </>
      )}

      <span
        className={`absolute left-0 right-0 text-center text-[9px] font-extrabold leading-none tracking-tight ${
          (orientation === 'white' && whiteWinning) || (orientation === 'black' && !whiteWinning)
            ? 'bottom-1'
            : 'top-1'
        } ${whiteWinning ? 'text-[#262522]' : 'text-[#ffffff]'}`}
      >
        {label}
      </span>
    </div>
  );
}

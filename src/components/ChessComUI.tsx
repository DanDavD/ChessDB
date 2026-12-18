'use client';

import type { MoveClassification } from '@/lib/types';

export const CHESSCOM_BADGE_META: Record<
  MoveClassification,
  { symbol: string; label: string; labelEs: string; bg: string; textColor: string; ring: string }
> = {
  book: {
    symbol: '📖',
    label: 'Book',
    labelEs: 'es de libro',
    bg: '#a88865',
    textColor: '#ffffff',
    ring: '#8c6f50',
  },
  best: {
    symbol: '★',
    label: 'Best',
    labelEs: 'es la mejor',
    bg: '#81b64c',
    textColor: '#ffffff',
    ring: '#5d9948',
  },
  excellent: {
    symbol: '!',
    label: 'Excellent',
    labelEs: 'es excelente',
    bg: '#96bc4b',
    textColor: '#ffffff',
    ring: '#6f9133',
  },
  good: {
    symbol: '✓',
    label: 'Good',
    labelEs: 'es buena',
    bg: '#96af8b',
    textColor: '#ffffff',
    ring: '#748d6a',
  },
  inaccuracy: {
    symbol: '?!',
    label: 'Inaccuracy',
    labelEs: 'es una imprecisión',
    bg: '#f0c15c',
    textColor: '#262522',
    ring: '#c79b3c',
  },
  mistake: {
    symbol: '?',
    label: 'Mistake',
    labelEs: 'es un error',
    bg: '#e58f2a',
    textColor: '#ffffff',
    ring: '#b86d16',
  },
  blunder: {
    symbol: '??',
    label: 'Blunder',
    labelEs: 'es un blunder',
    bg: '#ca3431',
    textColor: '#ffffff',
    ring: '#992220',
  },
};

export function MoveBadge({
  classification,
  size = 'sm',
}: {
  classification: MoveClassification;
  size?: 'xs' | 'sm' | 'md' | 'board';
}) {
  const meta = CHESSCOM_BADGE_META[classification];
  const sizeClass =
    size === 'xs'
      ? 'h-4 w-4 text-[9px]'
      : size === 'sm'
        ? 'h-5 w-5 text-[10px]'
        : size === 'board'
          ? 'h-6 w-6 text-[11px] shadow-md ring-2 ring-black/25'
          : 'h-6 w-6 text-xs';

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-extrabold leading-none select-none ${sizeClass}`}
      style={{ backgroundColor: meta.bg, color: meta.textColor }}
      title={meta.label}
    >
      {meta.symbol}
    </span>
  );
}

export function CoachAvatar({ size = 54 }: { size?: number }) {
  return (
    <div
      style={{ width: size, height: size }}
      className="relative shrink-0 overflow-hidden rounded-lg bg-[#383633] flex items-end justify-center select-none"
    >
      <svg viewBox="0 0 64 64" className="h-full w-full">
        {/* Background */}
        <rect width="64" height="64" fill="#353330" />
        {/* Hoodie shoulders */}
        <path d="M8 64 C10 49, 20 44, 32 44 C44 44, 54 49, 56 64 Z" fill="#8b1e24" />
        <path d="M24 46 L32 56 L40 46" fill="#691419" />
        {/* Neck */}
        <rect x="27" y="38" width="10" height="9" rx="4" fill="#e6b89c" />
        {/* Head */}
        <ellipse cx="32" cy="27" rx="11.5" ry="13.5" fill="#f1c7ab" />
        {/* Hair */}
        <path
          d="M20 24 C20 14, 26 11, 32 11 C39 11, 44 15, 44 24 C42 19, 38 17, 32 17 C26 17, 22 19, 20 24 Z"
          fill="#2e231c"
        />
        {/* Glasses */}
        <rect x="23" y="23" width="7.5" height="5.5" rx="1.5" fill="none" stroke="#1f1e1c" strokeWidth="1.4" />
        <rect x="33.5" y="23" width="7.5" height="5.5" rx="1.5" fill="none" stroke="#1f1e1c" strokeWidth="1.4" />
        <line x1="30.5" y1="25.5" x2="33.5" y2="25.5" stroke="#1f1e1c" strokeWidth="1.4" />
        {/* Eyes */}
        <circle cx="26.7" cy="25.8" r="1.2" fill="#231f20" />
        <circle cx="37.2" cy="25.8" r="1.2" fill="#231f20" />
        {/* Beard & Smile */}
        <path
          d="M23.5 31 C24 37.5, 28 40, 32 40 C36 40, 40 37.5, 40.5 31 C38.5 33, 35.5 33.5, 32 33.5 C28.5 33.5, 25.5 33, 23.5 31 Z"
          fill="#3a2a20"
        />
        <path d="M28.5 34.5 Q32 37 35.5 34.5" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" fill="none" />
      </svg>
    </div>
  );
}

export function PawnAvatar({ size = 32, dark = false }: { size?: number; dark?: boolean }) {
  return (
    <div
      style={{ width: size, height: size }}
      className={`shrink-0 overflow-hidden rounded flex items-center justify-center select-none ${
        dark ? 'bg-[#3d3b37]' : 'bg-[#dcdad6]'
      }`}
    >
      <svg viewBox="0 0 36 36" className="h-[82%] w-[82%]">
        <circle cx="18" cy="11" r="5" fill={dark ? '#8b8987' : '#a7a5a1'} />
        <path
          d="M12 18.5 C12 16.8, 14.5 16, 18 16 C21.5 16, 24 16.8, 24 18.5 C24 19.6, 22.8 20.3, 21.3 20.6 L23.5 27.5 C25.2 28.2, 26.5 29.6, 26.5 31.5 L9.5 31.5 C9.5 29.6, 10.8 28.2, 12.5 27.5 L14.7 20.6 C13.2 20.3, 12 19.6, 12 18.5 Z"
          fill={dark ? '#73716e' : '#969490'}
        />
      </svg>
    </div>
  );
}

export function ResultSquare({ result }: { result: 'win' | 'loss' | 'draw' }) {
  if (result === 'win') {
    return (
      <span className="inline-flex h-4 w-4 items-center justify-center rounded-[3px] bg-[#81b64c] text-[11px] font-black leading-none text-white">
        +
      </span>
    );
  }
  if (result === 'loss') {
    return (
      <span className="inline-flex h-4 w-4 items-center justify-center rounded-[3px] bg-[#ca3431] text-[11px] font-black leading-none text-white">
        −
      </span>
    );
  }
  return (
    <span className="inline-flex h-4 w-4 items-center justify-center rounded-[3px] bg-[#7b7975] text-[11px] font-black leading-none text-white">
      =
    </span>
  );
}

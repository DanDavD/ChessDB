'use client';

import type { MoveClassification } from '@/lib/types';

export const CHESSCOM_BADGE_META: Record<
  MoveClassification,
  { symbol: string; label: string; labelEn: string; bg: string; lip: string }
> = {
  book: {
    symbol: 'book',
    label: 'Book',
    labelEn: 'is a book move',
    bg: '#a88865',
    lip: '#856a4c',
  },
  best: {
    symbol: 'best',
    label: 'Best',
    labelEn: 'is best',
    bg: '#96bc4b',
    lip: '#769638',
  },
  excellent: {
    symbol: 'excellent',
    label: 'Excellent',
    labelEn: 'is excellent',
    bg: '#96bc4b',
    lip: '#769638',
  },
  good: {
    symbol: 'good',
    label: 'Good',
    labelEn: 'is good',
    bg: '#96af8b',
    lip: '#758c6c',
  },
  inaccuracy: {
    symbol: 'inaccuracy',
    label: 'Inaccuracy',
    labelEn: 'is an inaccuracy',
    bg: '#f0c15c',
    lip: '#c99b38',
  },
  mistake: {
    symbol: 'mistake',
    label: 'Mistake',
    labelEn: 'is a mistake',
    bg: '#e58f2a',
    lip: '#bc6f18',
  },
  blunder: {
    symbol: 'blunder',
    label: 'Blunder',
    labelEn: 'is a blunder',
    bg: '#ca3431',
    lip: '#9d2320',
  },
};

/**
 * Exact Chess.com Game Review circular SVG badges (matching official icon sprite).
 */
export function MoveBadge({
  classification,
  size = 'sm',
}: {
  classification: MoveClassification;
  size?: 'xs' | 'sm' | 'md' | 'board';
}) {
  const meta = CHESSCOM_BADGE_META[classification];
  const px =
    size === 'xs' ? 16 : size === 'sm' ? 20 : size === 'board' ? 26 : 24;

  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 64 64"
      className={`inline-block shrink-0 select-none ${
        size === 'board' ? 'drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)]' : ''
      }`}
      aria-label={meta.label}
      role="img"
    >
      {/* Bottom 3D lip */}
      <circle cx="32" cy="34" r="29" fill={meta.lip} />
      {/* Main badge circle */}
      <circle cx="32" cy="31" r="29" fill={meta.bg} />

      {/* Exact Chess.com white icon glyph */}
      {classification === 'best' && (
        <path
          d="M32 13.5l5.1 10.6 11.7 1.6-8.5 8.2 2.1 11.6L32 39.9l-10.4 5.6 2.1-11.6-8.5-8.2 11.7-1.6z"
          fill="#ffffff"
          stroke="#ffffff"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
      )}

      {(classification === 'excellent' || classification === 'good') && (
        <path
          d="M17.5 32.5l9.5 9.5 19.5-20"
          fill="none"
          stroke="#ffffff"
          strokeWidth="7.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}

      {classification === 'book' && (
        <g fill="#ffffff">
          {/* Left page */}
          <path d="M15 20.5c5.5-2.2 11-1.5 15.2 1.2v24.5c-4.2-2.2-9.7-2.7-15.2-.8V20.5z" />
          {/* Right page */}
          <path d="M49 20.5c-5.5-2.2-11-1.5-15.2 1.2v24.5c4.2-2.2 9.7-2.7 15.2-.8V20.5z" />
        </g>
      )}

      {classification === 'mistake' && (
        <g fill="#ffffff">
          <path d="M22.8 22.8c.5-5.7 4.7-9.3 10.6-9.3 6.2 0 10.3 3.4 10.3 8.5 0 3.7-1.9 6-5.2 7.8-2.3 1.3-3.1 2.2-3.1 4.4v1.4h-7.2v-2.1c0-3.9 1.6-6.2 4.9-8 2.2-1.2 3.1-2.1 3.1-3.6 0-1.6-1.2-2.7-3.1-2.7-2 0-3.3 1.2-3.6 3.6h-6.7z" />
          <rect x="28" y="40.5" width="7.6" height="7.6" rx="1.6" />
        </g>
      )}

      {classification === 'blunder' && (
        <g fill="#ffffff">
          {/* Left ? */}
          <path d="M12.2 23.6c.4-5 3.9-8.1 9-8.1 5.2 0 8.6 2.9 8.6 7.3 0 3.2-1.5 5.2-4.4 6.7-1.9 1.1-2.5 1.8-2.5 3.7v1.1h-6.1v-1.7c0-3.3 1.4-5.3 4.1-6.8 1.8-1 2.5-1.7 2.5-3 0-1.3-1-2.2-2.5-2.2-1.7 0-2.7 1-3 3h-5.7z" />
          <rect x="16.8" y="38.8" width="6.4" height="6.4" rx="1.3" />
          {/* Right ? */}
          <path d="M33.2 23.6c.4-5 3.9-8.1 9-8.1 5.2 0 8.6 2.9 8.6 7.3 0 3.2-1.5 5.2-4.4 6.7-1.9 1.1-2.5 1.8-2.5 3.7v1.1h-6.1v-1.7c0-3.3 1.4-5.3 4.1-6.8 1.8-1 2.5-1.7 2.5-3 0-1.3-1-2.2-2.5-2.2-1.7 0-2.7 1-3 3h-5.7z" />
          <rect x="37.8" y="38.8" width="6.4" height="6.4" rx="1.3" />
        </g>
      )}

      {classification === 'inaccuracy' && (
        <g fill="#ffffff">
          {/* Left ? */}
          <path d="M13.5 23.5c.4-5 3.9-8.1 9-8.1 5.2 0 8.6 2.9 8.6 7.3 0 3.2-1.5 5.2-4.4 6.7-1.9 1.1-2.5 1.8-2.5 3.7v1.1h-6.1v-1.7c0-3.3 1.4-5.3 4.1-6.8 1.8-1 2.5-1.7 2.5-3 0-1.3-1-2.2-2.5-2.2-1.7 0-2.7 1-3 3h-5.7z" />
          <rect x="18.1" y="38.8" width="6.4" height="6.4" rx="1.3" />
          {/* Right ! */}
          <rect x="39.2" y="16" width="7.2" height="19.5" rx="1.8" />
          <rect x="39.2" y="38.8" width="7.2" height="6.4" rx="1.5" />
        </g>
      )}
    </svg>
  );
}

/**
 * High-resolution Coach Levy (GothamChess) Chess.com-style vector avatar.
 */
export function CoachAvatar({ size = 54 }: { size?: number }) {
  return (
    <div
      style={{ width: size, height: size }}
      className="relative shrink-0 overflow-hidden rounded-lg bg-[#2e2c29] flex items-end justify-center select-none"
      title="Coach Levy"
    >
      <svg viewBox="0 0 96 96" className="h-full w-full">
        {/* Background */}
        <rect width="96" height="96" fill="#2b2926" />
        {/* Maroon Hoodie Body */}
        <path d="M10 96 C12 74, 28 66, 48 66 C68 66, 84 74, 86 96 Z" fill="#7a181c" />
        {/* Hoodie collar & hood folds */}
        <path d="M27 68 C33 78, 41 82, 48 82 C55 82, 63 78, 69 68 C62 72, 55 74, 48 74 C41 74, 34 72, 27 68 Z" fill="#591013" />
        <path d="M35 76 L37 94" stroke="#992328" strokeWidth="2.2" strokeLinecap="round" opacity="0.65" />
        <path d="M61 76 L59 94" stroke="#992328" strokeWidth="2.2" strokeLinecap="round" opacity="0.65" />
        {/* Neck */}
        <path d="M40 57 L56 57 L55 73 C51 76, 45 76, 41 73 Z" fill="#e6b696" />
        <path d="M40 57 Q48 65 56 57 L56 63 Q48 68 40 63 Z" fill="#d39e7d" opacity="0.65" />
        {/* Ears */}
        <ellipse cx="29.5" cy="43" rx="3.2" ry="5.5" fill="#eab999" />
        <ellipse cx="66.5" cy="43" rx="3.2" ry="5.5" fill="#eab999" />
        {/* Head shape (Levy's clean oval/rectangular face) */}
        <path
          d="M30 34 C30 20, 38 15, 48 15 C58 15, 66 20, 66 34 L65 48 C64 59, 57 65, 48 65 C39 65, 32 59, 31 48 Z"
          fill="#f4cbb0"
        />
        {/* Short dark styled hair (exact Levy silhouette from Choose Your Coach) */}
        <path
          d="M28.5 38 C27.5 23, 33 12, 48 11 C63 12, 68.5 23, 67.5 38 C65.5 32, 64 25, 60 22 C56 20, 52 20.5, 48 20.5 C44 20.5, 40 20, 36 22 C32 25, 30.5 32, 28.5 38 Z"
          fill="#26201c"
        />
        {/* Subtle hairline shading */}
        <path
          d="M34 17 C40 13.5, 56 13.5, 62 17"
          stroke="#3a312b"
          strokeWidth="2.5"
          strokeLinecap="round"
          fill="none"
          opacity="0.7"
        />
        {/* Eyebrows */}
        <path d="M35 34.5 Q40 32.5 44.5 34.5" stroke="#2c221d" strokeWidth="2.2" strokeLinecap="round" fill="none" />
        <path d="M51.5 34.5 Q56 32.5 61 34.5" stroke="#2c221d" strokeWidth="2.2" strokeLinecap="round" fill="none" />
        {/* Rimless / Thin light Glasses (exact Levy style) */}
        <rect x="33.5" y="36.5" width="12" height="8" rx="2.2" fill="#ffffff" fillOpacity="0.16" stroke="#dedbd6" strokeWidth="1.5" />
        <rect x="50.5" y="36.5" width="12" height="8" rx="2.2" fill="#ffffff" fillOpacity="0.16" stroke="#dedbd6" strokeWidth="1.5" />
        <line x1="45.5" y1="40" x2="50.5" y2="40" stroke="#dedbd6" strokeWidth="1.5" />
        <line x1="30.5" y1="39.5" x2="33.5" y2="39.5" stroke="#dedbd6" strokeWidth="1.3" />
        <line x1="62.5" y1="39.5" x2="65.5" y2="39.5" stroke="#dedbd6" strokeWidth="1.3" />
        {/* Eyes */}
        <circle cx="39.5" cy="40.5" r="1.8" fill="#1e1b18" />
        <circle cx="56.5" cy="40.5" r="1.8" fill="#1e1b18" />
        <circle cx="40.1" cy="39.9" r="0.55" fill="#ffffff" />
        <circle cx="57.1" cy="39.9" r="0.55" fill="#ffffff" />
        {/* Nose */}
        <path d="M48 40 L46.8 47.5 Q48 48.8 50 47.5" stroke="#d19d7c" strokeWidth="1.5" strokeLinecap="round" fill="none" />
        {/* Signature Levy Goatee + Mustache */}
        <path
          d="M40 50.5 C42 48.2, 54 48.2, 56 50.5 C57.2 53, 57 59, 54.5 62.5 C52 65.2, 44 65.2, 41.5 62.5 C39 59, 38.8 53, 40 50.5 Z"
          fill="#2d231d"
        />
        {/* Confident friendly smile */}
        <path
          d="M42.5 53.5 Q48 57.5 53.5 53.5 C52.2 56.5, 43.8 56.5, 42.5 53.5 Z"
          fill="#ffffff"
        />
        {/* Chin tuft detail */}
        <path d="M46 58.8 L50 58.8" stroke="#45362d" strokeWidth="1.2" strokeLinecap="round" />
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

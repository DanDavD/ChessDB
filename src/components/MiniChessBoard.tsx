'use client';

import { useMemo } from 'react';
import { Chess } from 'chess.js';
import type { CoachArrow } from '@/lib/kid-kia-curriculum';

interface MiniChessBoardProps {
  fen?: string;
  pgn?: string;
  orientation?: 'white' | 'black';
  arrows?: CoachArrow[];
  highlightSquares?: string[];
  className?: string;
}

const PIECE_UNICODE: Record<string, string> = {
  K: '♔',
  Q: '♕',
  R: '♖',
  B: '♗',
  N: '♘',
  P: '♙',
  k: '♚',
  q: '♛',
  r: '♜',
  b: '♝',
  n: '♞',
  p: '♟',
};

function parseBoard(fen: string): (string | null)[][] {
  const rows = fen.split(' ')[0].split('/');
  return rows.map((row) => {
    const cells: (string | null)[] = [];
    for (const ch of row) {
      if (ch >= '1' && ch <= '8') {
        const emptyCount = parseInt(ch, 10);
        for (let i = 0; i < emptyCount; i++) cells.push(null);
      } else {
        cells.push(ch);
      }
    }
    return cells;
  });
}

function squareToCoords(sq: string, orientation: 'white' | 'black'): { x: number; y: number } {
  const file = sq.charCodeAt(0) - 'a'.charCodeAt(0); // 0..7
  const rank = parseInt(sq[1], 10) - 1; // 0..7
  const col = orientation === 'white' ? file : 7 - file;
  const row = orientation === 'white' ? 7 - rank : rank;
  return { x: col * 100 + 50, y: row * 100 + 50 };
}

export function MiniChessBoard({
  fen,
  pgn,
  orientation = 'white',
  arrows = [],
  highlightSquares = [],
  className = '',
}: MiniChessBoardProps) {
  const resolvedFen = useMemo(() => {
    if (fen) return fen;
    if (pgn) {
      try {
        const c = new Chess();
        c.loadPgn(pgn);
        return c.fen();
      } catch {
        // fallback
      }
    }
    return 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  }, [fen, pgn]);

  const grid = useMemo(() => parseBoard(resolvedFen), [resolvedFen]);
  const highlightSet = useMemo(() => new Set(highlightSquares), [highlightSquares]);

  const squares: {
    key: string;
    sqName: string;
    x: number;
    y: number;
    isDark: boolean;
    piece: string | null;
  }[] = [];

  for (let displayRow = 0; displayRow < 8; displayRow++) {
    for (let displayCol = 0; displayCol < 8; displayCol++) {
      const boardRow = orientation === 'white' ? displayRow : 7 - displayRow;
      const boardCol = orientation === 'white' ? displayCol : 7 - displayCol;
      const fileChar = String.fromCharCode('a'.charCodeAt(0) + boardCol);
      const rankNum = 8 - boardRow;
      const sqName = `${fileChar}${rankNum}`;
      const isDark = (boardRow + boardCol) % 2 === 1;
      const piece = grid[boardRow]?.[boardCol] ?? null;

      squares.push({
        key: `${displayRow}-${displayCol}`,
        sqName,
        x: displayCol * 100,
        y: displayRow * 100,
        isDark,
        piece,
      });
    }
  }

  return (
    <svg
      viewBox="0 0 800 800"
      className={`block aspect-square w-full rounded-[4px] overflow-hidden select-none shadow-md ${className}`}
      aria-label="Chess board preview"
    >
      {/* Squares */}
      {squares.map((sq) => (
        <g key={sq.key}>
          <rect
            x={sq.x}
            y={sq.y}
            width="100"
            height="100"
            fill={sq.isDark ? '#779556' : '#ebecd0'}
          />
          {highlightSet.has(sq.sqName) && (
            <rect
              x={sq.x}
              y={sq.y}
              width="100"
              height="100"
              fill="rgba(245, 246, 130, 0.55)"
            />
          )}
        </g>
      ))}

      {/* Pieces */}
      {squares.map((sq) => {
        if (!sq.piece) return null;
        const isWhite = sq.piece === sq.piece.toUpperCase();
        const glyph = PIECE_UNICODE[sq.piece.toLowerCase()] || '';
        return (
          <text
            key={`p-${sq.key}`}
            x={sq.x + 50}
            y={sq.y + 76}
            textAnchor="middle"
            fontSize="76"
            fontFamily="Georgia, 'Times New Roman', serif"
            fill={isWhite ? '#ffffff' : '#1e1d1a'}
            stroke={isWhite ? '#1e1d1a' : '#ffffff'}
            strokeWidth={isWhite ? '3.5' : '1.4'}
            paintOrder="stroke"
          >
            {glyph}
          </text>
        );
      })}

      {/* Arrows */}
      {arrows.map((a, idx) => {
        if (a.startSquare.length < 2 || a.endSquare.length < 2) return null;
        const from = squareToCoords(a.startSquare, orientation);
        const to = squareToCoords(a.endSquare, orientation);
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len;
        const uy = dy / len;
        // Pull tip back slightly for crisp arrowhead
        const endX = to.x - ux * 24;
        const endY = to.y - uy * 24;
        const headSize = 30;
        const leftX = to.x - ux * headSize - uy * (headSize * 0.58);
        const leftY = to.y - uy * headSize + ux * (headSize * 0.58);
        const rightX = to.x - ux * headSize + uy * (headSize * 0.58);
        const rightY = to.y - uy * headSize - ux * (headSize * 0.58);

        return (
          <g key={`arr-${idx}-${a.startSquare}-${a.endSquare}`} opacity="0.9">
            <line
              x1={from.x}
              y1={from.y}
              x2={endX}
              y2={endY}
              stroke={a.color}
              strokeWidth="18"
              strokeLinecap="round"
            />
            <polygon
              points={`${to.x},${to.y} ${leftX},${leftY} ${rightX},${rightY}`}
              fill={a.color}
            />
          </g>
        );
      })}
    </svg>
  );
}

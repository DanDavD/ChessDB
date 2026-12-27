import { Chess, type Square } from 'chess.js';
import type { CoachArrow } from './kid-kia-curriculum';

const PIECE_VALUE: Record<string, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 100,
};

const PIECE_NAME_ES: Record<string, string> = {
  p: 'Peón',
  n: 'Caballo',
  b: 'Alfil',
  r: 'Torre',
  q: 'Dama',
  k: 'Rey',
};

export interface DetectedThreat {
  from: string;
  to: string;
  attackerPiece: string;
  targetPiece: string;
  isUndefended: boolean;
  isHigherValue: boolean;
  label: string;
}

/**
 * Inspects the current FEN and finds all immediate tactical threats the opponent
 * is aiming at `userColor`'s pieces (undefended pieces, favorable captures, or checks).
 */
export function detectOpponentThreats(
  fen: string,
  userColor: 'white' | 'black'
): { threats: DetectedThreat[]; arrows: CoachArrow[] } {
  try {
    const userChar = userColor === 'white' ? 'w' : 'b';
    const oppChar = userColor === 'white' ? 'b' : 'w';

    // Build a probe FEN with opponent to move so chess.js gives all exact opponent captures!
    const parts = fen.split(' ');
    parts[1] = oppChar;
    parts[3] = '-';
    const oppTurnFen = parts.join(' ');

    const oppChess = new Chess();
    try {
      oppChess.load(oppTurnFen);
    } catch {
      // If user's king is already in check, fall back cleanly
      return { threats: [], arrows: [] };
    }

    const oppMoves = oppChess.moves({ verbose: true });
    const threats: DetectedThreat[] = [];
    const seen = new Set<string>();

    for (const m of oppMoves) {
      if (!m.captured) continue;
      const targetVal = PIECE_VALUE[m.captured] || 1;
      const attackerVal = PIECE_VALUE[m.piece] || 1;

      // Check whether the user defends m.to (using chess.js isAttacked)
      const isDefendedByUser = oppChess.isAttacked(m.to as Square, userChar);
      const isUndefended = !isDefendedByUser;
      const isHigherValue = targetVal > attackerVal;

      if (!isUndefended && !isHigherValue) continue;

      const key = `${m.from}-${m.to}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const attackerName = PIECE_NAME_ES[m.piece] || 'Pieza';
      const targetName = PIECE_NAME_ES[m.captured] || 'pieza';

      threats.push({
        from: m.from,
        to: m.to,
        attackerPiece: m.piece,
        targetPiece: m.captured,
        isUndefended,
        isHigherValue,
        label: isUndefended
          ? `${attackerName} (${m.from}) amenaza tu ${targetName} sin defensa en ${m.to}`
          : `${attackerName} (${m.from}) ataca tu ${targetName} en ${m.to}`,
      });
    }

    threats.sort((a, b) => {
      const scoreA = (PIECE_VALUE[a.targetPiece] || 1) + (a.isUndefended ? 5 : 0);
      const scoreB = (PIECE_VALUE[b.targetPiece] || 1) + (b.isUndefended ? 5 : 0);
      return scoreB - scoreA;
    });

    const top = threats.slice(0, 4);
    const arrows: CoachArrow[] = top.map((t) => ({
      startSquare: t.from,
      endSquare: t.to,
      color: 'rgba(202, 52, 49, 0.92)',
    }));

    return { threats: top, arrows };
  } catch {
    return { threats: [], arrows: [] };
  }
}

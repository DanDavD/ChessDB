import { Chess } from 'chess.js';
import type { GamePhase, MoveClassification } from './types';

/**
 * Normalizes a FEN to its 4-field EPD (board, turn, castling, en-passant)
 * so positions can be matched even across transpositions.
 */
export function fenToEpd(fen: string): string {
  const parts = fen.trim().split(/\s+/);
  return parts.slice(0, 4).join(' ');
}

/**
 * Extracts a clean opening family from a full ECO opening name.
 */
export function extractOpeningFamily(name: string): string {
  if (!name) return 'Unknown';
  const clean = name.split(':')[0].split(',')[0].trim();
  const lower = clean.toLowerCase();

  if (lower.includes("king's indian attack")) return "King's Indian Attack";
  if (lower.includes("king's indian defense") || lower.includes("king's indian defence")) {
    return "King's Indian Defense";
  }
  if (lower.includes('pirc')) return 'Pirc Defense';
  if (lower.includes('modern defense') || lower.includes('robatsch')) return 'Modern Defense';
  if (lower.includes('réti') || lower.includes('reti')) return 'Réti Opening';
  if (lower.includes('grünfeld') || lower.includes('grunfeld')) return 'Grünfeld Defense';
  if (lower.includes('sicilian')) return 'Sicilian Defense';
  if (lower.includes('french')) return 'French Defense';
  if (lower.includes('caro-kann')) return 'Caro-Kann Defense';
  if (lower.includes("queen's gambit")) return "Queen's Gambit";
  if (lower.includes('london')) return 'London System';
  if (lower.includes('italian') || lower.includes('giuoco')) return 'Italian Game';
  if (lower.includes('ruy lopez') || lower.includes('spanish')) return 'Ruy Lopez';
  if (lower.includes('english')) return 'English Opening';
  if (lower.includes('scandinavian')) return 'Scandinavian Defense';
  if (lower.includes('slav')) return 'Slav Defense';
  if (lower.includes('nimzo-indian')) return 'Nimzo-Indian Defense';
  if (lower.includes("queen's indian")) return "Queen's Indian Defense";
  if (lower.includes('catalan')) return 'Catalan Opening';
  if (lower.includes('vienna')) return 'Vienna Game';
  if (lower.includes('scotch')) return 'Scotch Game';
  if (lower.includes('petrov') || lower.includes("petroff")) return "Petrov's Defense";
  if (lower.includes('philidor')) return 'Philidor Defense';
  if (lower.includes('benoni')) return 'Benoni Defense';
  if (lower.includes('dutch')) return 'Dutch Defense';
  if (lower.includes('trompowsky')) return 'Trompowsky Attack';
  if (lower.includes('bird')) return "Bird's Opening";
  if (lower.includes('four knights')) return 'Four Knights Game';
  if (lower.includes("king's gambit")) return "King's Gambit";
  if (lower.includes('alekhine')) return "Alekhine's Defense";
  return clean;
}

/**
 * Detects whether the user played a King's Indian Attack (KIA) setup as White
 * or a King's Indian Defense (KID) / Pirc setup as Black, even across transpositions
 * (e.g., Réti -> KIA, Pirc/Modern -> KID).
 */
export function detectStructureTag(
  pgn: string,
  userColor: 'white' | 'black',
  openingFamily: string
): string {
  try {
    const chess = new Chess();
    chess.loadPgn(pgn);
    const history = chess.history({ verbose: true }).slice(0, 20);
    const userMoves = history.filter((m) =>
      userColor === 'white' ? m.color === 'w' : m.color === 'b'
    );
    const sans = new Set(userMoves.map((m) => m.san.replace(/[+#]/g, '')));

    if (userColor === 'white') {
      const hasFianchetto = sans.has('g3') && sans.has('Bg2');
      const hasKnight = sans.has('Nf3');
      const hasKIAName =
        openingFamily === "King's Indian Attack" ||
        openingFamily === 'Réti Opening';
      if ((hasFianchetto && hasKnight) || (hasKIAName && (hasFianchetto || hasKnight))) {
        return 'KIA Setup (Blancas)';
      }
    } else {
      const hasFianchetto = sans.has('g6') && sans.has('Bg7');
      const hasKnight = sans.has('Nf6');
      const hasD6 = sans.has('d6');
      const hasKIDName =
        openingFamily === "King's Indian Defense" ||
        openingFamily === 'Pirc Defense' ||
        openingFamily === 'Modern Defense';
      if ((hasFianchetto && (hasKnight || hasD6)) || (hasKIDName && hasFianchetto)) {
        return 'KID / Pirc Setup (Negras)';
      }
    }
  } catch {
    // ignore malformed PGN
  }
  return openingFamily || 'Otro';
}

/**
 * Converts centipawn evaluation (from White's perspective) to White's win probability (0-100).
 * Formula matches Lichess's empirical win-percentage curve.
 */
export function cpToWinPercent(cp: number, mate: number | null = null): number {
  if (mate !== null) {
    return mate > 0 ? 100 : 0;
  }
  const clamped = Math.max(-1000, Math.min(1000, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

/**
 * Computes Lichess-style move accuracy (0-100) from win% before and after the move
 * (from the mover's perspective).
 */
export function moveAccuracyFromWinLoss(winPctLoss: number): number {
  const loss = Math.max(0, winPctLoss);
  const acc = 103.1668 * Math.exp(-0.04354 * loss) - 3.1669;
  return Math.max(0, Math.min(100, acc));
}

/**
 * Classifies a move based on win% loss, centipawn loss, and whether it matched engine best.
 */
export function classifyMove(params: {
  isBook: boolean;
  isBest: boolean;
  winPctLoss: number;
  cpLoss: number;
}): MoveClassification {
  if (params.isBook) return 'book';
  if (params.isBest || (params.winPctLoss <= 1.0 && params.cpLoss <= 15)) return 'best';
  if (params.winPctLoss <= 3.5 && params.cpLoss <= 40) return 'excellent';
  if (params.winPctLoss <= 7.5 && params.cpLoss <= 85) return 'good';
  if (params.winPctLoss <= 14 || (params.cpLoss > 85 && params.cpLoss <= 140)) return 'inaccuracy';
  if (params.winPctLoss <= 24 || (params.cpLoss > 140 && params.cpLoss <= 260)) return 'mistake';
  return 'blunder';
}

/**
 * Determines game phase (opening / middlegame / endgame) from ply and remaining non-pawn material.
 */
export function detectGamePhase(fen: string, ply: number): GamePhase {
  const boardPart = fen.split(' ')[0];
  let material = 0;
  let queens = 0;
  for (const ch of boardPart) {
    switch (ch.toLowerCase()) {
      case 'q':
        material += 9;
        queens += 1;
        break;
      case 'r':
        material += 5;
        break;
      case 'b':
      case 'n':
        material += 3;
        break;
    }
  }
  if (material <= 24 || (queens === 0 && material <= 28)) {
    return 'endgame';
  }
  if (ply <= 20) {
    return 'opening';
  }
  return 'middlegame';
}

/**
 * Parses `[%clk H:MM:SS.d]` clock timestamps from Chess.com PGN comments per ply.
 */
export function extractClockSecondsFromPgn(pgn: string): (number | null)[] {
  const clocks: (number | null)[] = [];
  const regex = /\[%clk\s+(\d+):(\d+):(\d+(?:\.\d+)?)\]/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(pgn)) !== null) {
    const h = parseInt(match[1], 10);
    const m = parseInt(match[2], 10);
    const s = parseFloat(match[3]);
    clocks.push(h * 3600 + m * 60 + s);
  }
  return clocks;
}

/**
 * Formats centipawn or mate evaluation cleanly (e.g. "+1.4", "-0.3", "#3").
 */
export function formatEval(cp: number, mate: number | null = null): string {
  if (mate !== null) {
    return mate > 0 ? `+M${mate}` : `-M${Math.abs(mate)}`;
  }
  const pawns = cp / 100;
  const sign = pawns > 0 ? '+' : '';
  return `${sign}${pawns.toFixed(1)}`;
}

/**
 * Converts a UCI move (e.g. "e2e4", "e7e8q") into SAN given a FEN.
 */
export function uciToSan(fen: string, uci: string | null): string | null {
  if (!uci || uci.length < 4) return null;
  try {
    const chess = new Chess(fen);
    const move = chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? uci[4] : undefined,
    });
    return move ? move.san : null;
  } catch {
    return null;
  }
}

/**
 * Converts a space-separated PV of UCI moves into readable SAN moves.
 */
export function pvUciToSan(fen: string, pvUci: string | null, maxMoves = 6): string[] {
  if (!pvUci) return [];
  const result: string[] = [];
  try {
    const chess = new Chess(fen);
    const ucis = pvUci.trim().split(/\s+/).slice(0, maxMoves);
    for (const uci of ucis) {
      if (uci.length < 4) break;
      const move = chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length > 4 ? uci[4] : undefined,
      });
      if (!move) break;
      result.push(move.san);
    }
  } catch {
    // ignore
  }
  return result;
}

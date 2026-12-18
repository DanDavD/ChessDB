export type MoveClassification =
  | 'book'
  | 'best'
  | 'excellent'
  | 'good'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder';

export type GamePhase = 'opening' | 'middlegame' | 'endgame';

export interface PlayerRecord {
  username: string;
  avatar: string | null;
  country: string | null;
  stats: Record<string, unknown> | null;
  lastSyncedAt: number | null;
}

export interface OpeningRecord {
  id: number;
  eco: string;
  name: string;
  family: string;
  pgn: string;
  epd: string;
  uci: string;
  plyCount: number;
}

export interface GameRecord {
  id: string;
  username: string;
  url: string;
  pgn: string;
  timeClass: string;
  timeControl: string;
  endTime: number;
  rated: boolean;
  userColor: 'white' | 'black';
  userRating: number;
  opponentUsername: string;
  opponentRating: number;
  result: 'win' | 'loss' | 'draw';
  termination: string;
  eco: string;
  openingName: string;
  openingFamily: string;
  structureTag: string;
  chesscomAccuracy: number | null;
  sfAccuracy: number | null;
  blundersCount: number;
  mistakesCount: number;
  inaccuraciesCount: number;
  movesCount: number;
  analyzedAt: number | null;
}

export interface GameMoveRecord {
  id?: number;
  gameId: string;
  ply: number;
  moveNumber: number;
  color: 'w' | 'b';
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  epdAfter: string;
  opponentPrevSan: string | null;
  opponentPrevUci: string | null;
  evalBefore: number; // centipawns from White perspective
  evalAfter: number;  // centipawns from White perspective
  mateBefore: number | null;
  mateAfter: number | null;
  bestMoveUci: string | null;
  bestMoveSan: string | null;
  pvUci: string | null;
  cpLoss: number;
  winPctBefore: number;
  winPctAfter: number;
  winPctLoss: number;
  classification: MoveClassification;
  phase: GamePhase;
  clockSeconds: number | null;
  isUserMove: boolean;
}

export interface DrillRecord {
  id: number;
  moveId: number;
  gameId: string;
  username: string;
  fen: string;
  epd: string;
  userColor: 'white' | 'black';
  moveNumber: number;
  opponentPrevSan: string | null;
  opponentPrevUci: string | null;
  playedSan: string;
  bestSan: string;
  bestUci: string;
  pvUci: string | null;
  evalBefore: number;
  evalAfter: number;
  cpLoss: number;
  classification: MoveClassification;
  openingName: string;
  openingFamily: string;
  structureTag: string;
  phase: GamePhase;
  opponentUsername: string;
  gameEndTime: number;
  attempts: number;
  solvedCount: number;
  streak: number;
  nextReviewAt: number;
  lastPracticedAt: number | null;
}

export interface CoachSettings {
  provider: 'gemini' | 'openai' | 'anthropic';
  apiKey: string;
  model: string;
}

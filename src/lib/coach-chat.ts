import { Chess } from 'chess.js';
import { ensureSchema } from '@/lib/db';

export const STANDARD_START_FEN =
  'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export interface CoachArrow {
  startSquare: string;
  endSquare: string;
  color: string;
}

export interface CoachDemoStep {
  ply: number;
  san: string;
  uci: string;
  fen: string;
  note: string;
  arrows?: CoachArrow[];
}

export interface VerifiedCoachDemo {
  id: string;
  title: string;
  kind: 'plan' | 'warning' | 'variation';
  startFen: string;
  orientation?: 'white' | 'black';
  steps: CoachDemoStep[];
  finalArrows: CoachArrow[];
}

export interface WhatIfLineContext {
  startFen: string;
  movesSan: string[];
  currentFen: string;
  sfEvalFormatted: string;
  sfBestReplySan?: string | null;
  sfPvSan?: string[];
}

export interface ValidatedWhatIfLine {
  startFen: string;
  movesSan: string[];
  currentFen: string;
  sfEvalFormatted: string;
  sfBestReplySan: string | null;
  sfPvSan: string[];
}

export interface PersistedChatTurn {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  demos: VerifiedCoachDemo[];
  fenSnapshot: string | null;
  whatIfLine: string | null;
  createdAt: number;
}

export interface SaveCoachMessageInput {
  threadKey: string;
  username?: string;
  role: 'user' | 'assistant';
  content: string;
  demos?: VerifiedCoachDemo[];
  fenSnapshot?: string | null;
  whatIfLine?: string | null;
  createdAt?: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cleanSanToken(raw: string): string {
  return raw
    .replace(/^\d+\.+\s*/, '')
    .replace(/[!?]+$/, '')
    .trim();
}

/**
 * Validates a FEN string using chess.js and returns the normalized FEN,
 * or null if invalid or illegal.
 */
export function validateFen(fen: unknown): string | null {
  if (typeof fen !== 'string') return null;
  const trimmed = fen.trim();
  if (!trimmed || trimmed.split(/\s+/).length < 4) return null;
  try {
    const chess = new Chess();
    chess.load(trimmed);
    return chess.fen();
  } catch {
    return null;
  }
}

export function mapArrowColor(color?: string): string {
  const lower = (color || '').trim().toLowerCase();
  if (lower.startsWith('rgba(') || lower.startsWith('rgb(') || lower.startsWith('#')) {
    return (color || '').trim();
  }
  if (lower === 'red') return 'rgba(202, 52, 49, 0.92)';
  if (lower === 'orange') return 'rgba(229, 143, 42, 0.92)';
  if (lower === 'blue') return 'rgba(58, 166, 255, 0.92)';
  return 'rgba(129, 182, 76, 0.92)';
}

export function sanitizeArrows(rawArrows: unknown): CoachArrow[] {
  if (!Array.isArray(rawArrows)) return [];
  const valid: CoachArrow[] = [];
  for (const item of rawArrows) {
    if (!isRecord(item)) continue;
    const startSquare = String(item.startSquare ?? '').trim().toLowerCase();
    const endSquare = String(item.endSquare ?? '').trim().toLowerCase();
    if (!/^[a-h][1-8]$/.test(startSquare) || !/^[a-h][1-8]$/.test(endSquare)) {
      continue;
    }
    const rawColor = typeof item.color === 'string' ? item.color : 'green';
    valid.push({
      startSquare,
      endSquare,
      color: mapArrowColor(rawColor),
    });
  }
  return valid;
}

function replayMovesFromFen(
  startFen: string,
  rawMoves: string[],
  rawNotes: string[]
): { startFen: string; steps: CoachDemoStep[] } | null {
  const verifiedStart = validateFen(startFen);
  if (!verifiedStart) return null;

  const chess = new Chess(verifiedStart);
  const steps: CoachDemoStep[] = [];

  for (let mIdx = 0; mIdx < rawMoves.length; mIdx++) {
    const sanClean = cleanSanToken(rawMoves[mIdx]);
    if (!sanClean) continue;
    try {
      const moved = chess.move(sanClean);
      if (!moved) break;
      steps.push({
        ply: steps.length + 1,
        san: moved.san,
        uci: `${moved.from}${moved.to}${moved.promotion ?? ''}`,
        fen: chess.fen(),
        note: rawNotes[mIdx] || moved.san,
      });
    } catch {
      // Stop sequence cleanly at first illegal move
      break;
    }
  }

  return { startFen: verifiedStart, steps };
}

/**
 * Validates every AI-generated demo move-by-move with chess.js so zero illegal moves
 * or malformed FENs can ever reach the client or database.
 */
export function validateRawAiDemos(
  rawDemos: unknown[],
  fallbackFen: string,
  defaultOrientation: 'white' | 'black',
  alternateStartFen?: string | null
): VerifiedCoachDemo[] {
  if (!Array.isArray(rawDemos)) return [];
  const verifiedFallback = validateFen(fallbackFen) ?? STANDARD_START_FEN;
  const verifiedAlternate = alternateStartFen ? validateFen(alternateStartFen) : null;
  const verified: VerifiedCoachDemo[] = [];

  for (let i = 0; i < rawDemos.length; i++) {
    const d = rawDemos[i];
    if (!isRecord(d)) continue;

    const title = String(d.title || `Coach Demo ${i + 1}`).trim();
    const kind: 'plan' | 'warning' | 'variation' =
      d.kind === 'warning' || d.kind === 'variation' ? d.kind : 'plan';

    const rawMoves = Array.isArray(d.moves) ? d.moves.map(String) : [];
    const rawNotes = Array.isArray(d.stepNotes) ? d.stepNotes.map(String) : [];
    const finalArrows = sanitizeArrows(d.arrows);

    const explicitStartFen =
      typeof d.startFen === 'string' ? validateFen(d.startFen) : null;

    let replayed: { startFen: string; steps: CoachDemoStep[] } | null = null;
    if (explicitStartFen) {
      replayed = replayMovesFromFen(explicitStartFen, rawMoves, rawNotes);
    } else {
      const fromFallback = replayMovesFromFen(verifiedFallback, rawMoves, rawNotes);
      if (
        fromFallback &&
        fromFallback.steps.length === 0 &&
        rawMoves.length > 0 &&
        verifiedAlternate &&
        verifiedAlternate !== verifiedFallback
      ) {
        const fromAlternate = replayMovesFromFen(verifiedAlternate, rawMoves, rawNotes);
        replayed =
          fromAlternate && fromAlternate.steps.length > 0 ? fromAlternate : fromFallback;
      } else {
        replayed = fromFallback;
      }
    }

    if (!replayed) continue;

    if (replayed.steps.length > 0 || finalArrows.length > 0) {
      verified.push({
        id: `demo-${Date.now()}-${i}`,
        title,
        kind,
        startFen: replayed.startFen,
        orientation: defaultOrientation,
        steps: replayed.steps,
        finalArrows,
      });
    }
  }

  return verified;
}

/**
 * Re-validates already-structured VerifiedCoachDemo entries using chess.js
 * before persisting to SQLite or returning persisted history to the client.
 */
export function sanitizeVerifiedDemos(rawDemos: unknown): VerifiedCoachDemo[] {
  if (!Array.isArray(rawDemos)) return [];
  const sanitized: VerifiedCoachDemo[] = [];

  for (let i = 0; i < rawDemos.length; i++) {
    const item = rawDemos[i];
    if (!isRecord(item)) continue;

    const verifiedStart = validateFen(item.startFen);
    if (!verifiedStart) continue;

    const id =
      typeof item.id === 'string' && item.id.trim()
        ? item.id.trim()
        : `demo-persisted-${i}`;
    const title =
      typeof item.title === 'string' && item.title.trim()
        ? item.title.trim()
        : `Coach Demo ${i + 1}`;
    const kind: 'plan' | 'warning' | 'variation' =
      item.kind === 'warning' || item.kind === 'variation' ? item.kind : 'plan';
    const orientation: 'white' | 'black' | undefined =
      item.orientation === 'white' || item.orientation === 'black'
        ? item.orientation
        : undefined;

    const chess = new Chess(verifiedStart);
    const steps: CoachDemoStep[] = [];
    const rawSteps = Array.isArray(item.steps) ? item.steps : [];

    for (const rawStep of rawSteps) {
      if (!isRecord(rawStep)) break;
      const sanClean = cleanSanToken(String(rawStep.san ?? ''));
      if (!sanClean) break;
      try {
        const moved = chess.move(sanClean);
        if (!moved) break;
        const stepArrows = sanitizeArrows(rawStep.arrows);
        const step: CoachDemoStep = {
          ply: steps.length + 1,
          san: moved.san,
          uci: `${moved.from}${moved.to}${moved.promotion ?? ''}`,
          fen: chess.fen(),
          note:
            typeof rawStep.note === 'string' && rawStep.note.trim()
              ? rawStep.note.trim()
              : moved.san,
        };
        if (stepArrows.length > 0) {
          step.arrows = stepArrows;
        }
        steps.push(step);
      } catch {
        break;
      }
    }

    const finalArrows = sanitizeArrows(item.finalArrows);
    if (steps.length > 0 || finalArrows.length > 0) {
      sanitized.push({
        id,
        title,
        kind,
        startFen: verifiedStart,
        ...(orientation ? { orientation } : {}),
        steps,
        finalArrows,
      });
    }
  }

  return sanitized;
}

/**
 * Safely parses `demos_json` from SQLite and verifies all moves and FENs via chess.js.
 */
export function parseDemosJson(demosJson: unknown): VerifiedCoachDemo[] {
  if (typeof demosJson !== 'string' || !demosJson.trim()) return [];
  try {
    const parsed: unknown = JSON.parse(demosJson);
    return sanitizeVerifiedDemos(parsed);
  } catch {
    return [];
  }
}

/**
 * Validates a student's hypothetical "what-if" line using chess.js.
 * Replays movesSan from startFen so currentFen, sfBestReplySan, and sfPvSan
 * are guaranteed 100% legal before reaching the AI prompt or database.
 */
export function validateWhatIfLine(raw: unknown): ValidatedWhatIfLine | null {
  if (!isRecord(raw)) return null;

  const verifiedStartFen = validateFen(raw.startFen);
  if (!verifiedStartFen) return null;

  const rawMoves = Array.isArray(raw.movesSan) ? raw.movesSan : [];
  const chess = new Chess(verifiedStartFen);
  const legalMovesSan: string[] = [];

  for (const token of rawMoves) {
    if (typeof token !== 'string') break;
    const sanClean = cleanSanToken(token);
    if (!sanClean) continue;
    try {
      const moved = chess.move(sanClean);
      if (!moved) break;
      legalMovesSan.push(moved.san);
    } catch {
      break;
    }
  }

  const verifiedCurrentFen = chess.fen();

  let verifiedBestReply: string | null = null;
  if (typeof raw.sfBestReplySan === 'string' && raw.sfBestReplySan.trim()) {
    const bestClean = cleanSanToken(raw.sfBestReplySan);
    if (bestClean) {
      try {
        const replyChess = new Chess(verifiedCurrentFen);
        const moved = replyChess.move(bestClean);
        if (moved) {
          verifiedBestReply = moved.san;
        }
      } catch {
        verifiedBestReply = null;
      }
    }
  }

  const verifiedPvSan: string[] = [];
  if (Array.isArray(raw.sfPvSan)) {
    const pvChess = new Chess(verifiedCurrentFen);
    for (const token of raw.sfPvSan) {
      if (typeof token !== 'string') break;
      const pvClean = cleanSanToken(token);
      if (!pvClean) continue;
      try {
        const moved = pvChess.move(pvClean);
        if (!moved) break;
        verifiedPvSan.push(moved.san);
      } catch {
        break;
      }
    }
  }

  const sfEvalFormatted =
    typeof raw.sfEvalFormatted === 'string' && raw.sfEvalFormatted.trim()
      ? raw.sfEvalFormatted.trim()
      : 'N/A';

  return {
    startFen: verifiedStartFen,
    movesSan: legalMovesSan,
    currentFen: verifiedCurrentFen,
    sfEvalFormatted,
    sfBestReplySan: verifiedBestReply,
    sfPvSan: verifiedPvSan,
  };
}

/**
 * Inserts a single chat turn into coach_chat_messages using parameterized SQL.
 */
export async function insertCoachChatMessage(
  input: SaveCoachMessageInput
): Promise<number> {
  const db = await ensureSchema();
  const threadKey = input.threadKey.trim();
  const username = (input.username || 'default').trim().toLowerCase() || 'default';
  const demosJson = JSON.stringify(input.demos ?? []);
  const fenSnapshot = input.fenSnapshot ? validateFen(input.fenSnapshot) : null;
  const whatIfLine =
    typeof input.whatIfLine === 'string' && input.whatIfLine.trim()
      ? input.whatIfLine.trim()
      : null;
  const createdAt = input.createdAt ?? Math.floor(Date.now() / 1000);

  const res = await db.execute({
    sql: `INSERT INTO coach_chat_messages (
            thread_key, username, role, content, demos_json, fen_snapshot, what_if_line, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      threadKey,
      username,
      input.role,
      input.content.trim(),
      demosJson,
      fenSnapshot,
      whatIfLine,
      createdAt,
    ],
  });

  return Number(res.lastInsertRowid);
}

import { NextRequest, NextResponse } from 'next/server';
import { Chess } from 'chess.js';
import { ensureSchema } from '@/lib/db';
import { CURATED_DAILY_PUZZLES, type DailyPuzzleItem } from '@/lib/daily-puzzles-pool';

function seededShuffle<T>(arr: T[], seedStr: string): T[] {
  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    hash = Math.imul(hash ^ (hash >>> 15), 2246822507);
    const j = Math.abs(hash) % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export interface HydratedDailyPuzzle extends DailyPuzzleItem {
  fen: string;
  solvedToday: boolean;
}

function pgnToFen(pgn: string): string {
  const c = new Chess();
  c.loadPgn(pgn);
  return c.fen();
}

export async function GET(req: NextRequest) {
  try {
    const db = await ensureSchema();
    const sp = req.nextUrl.searchParams;
    let username = sp.get('username')?.trim().toLowerCase() || '';
    const refreshSeed = sp.get('seed') || '0';

    if (!username) {
      const pRes = await db.execute(
        'SELECT username FROM players ORDER BY last_synced_at DESC LIMIT 1'
      );
      username = pRes.rows[0]?.username ? String(pRes.rows[0].username) : 'default';
    }

    const todayKey = new Date().toISOString().slice(0, 10);

    // 1. Compute live Target Elo = recent opponent average + 200
    const oppRes = await db.execute({
      sql: `SELECT opponent_rating, user_rating FROM games WHERE username = ? ORDER BY end_time DESC LIMIT 30`,
      args: [username],
    });
    const oppRatings = oppRes.rows
      .map((r) => Number(r.opponent_rating))
      .filter((n) => n > 100 && n < 3500);
    const userCurrentElo = oppRes.rows[0] ? Number(oppRes.rows[0].user_rating) : 1000;
    const opponentAvgElo =
      oppRatings.length > 0
        ? Math.round(oppRatings.reduce((a, b) => a + b, 0) / oppRatings.length)
        : userCurrentElo;
    const targetTrainingElo = Math.max(
      600,
      Math.min(2600, Math.round((opponentAvgElo + 200) / 10) * 10)
    );

    // 2. Load today's completed daily puzzles
    const doneRes = await db.execute({
      sql: `SELECT puzzle_id FROM daily_puzzle_completions WHERE date_key = ? AND username = ?`,
      args: [todayKey, username],
    });
    const solvedSet = new Set(doneRes.rows.map((r) => String(r.puzzle_id)));

    // 3. Pull up to 2 real personal blunder puzzles per system (KID / KIA) from user's games!
    const drillsRes = await db.execute({
      sql: `SELECT id, game_id, fen, user_color, move_number, opponent_prev_san,
                   played_san, best_san, best_uci, cp_loss, structure_tag, opening_name
            FROM drills
            WHERE username = ?
            ORDER BY next_review_at ASC, cp_loss DESC
            LIMIT 30`,
      args: [username],
    });

    const personalKid: HydratedDailyPuzzle[] = [];
    const personalKia: HydratedDailyPuzzle[] = [];

    for (const r of drillsRes.rows) {
      const struct = String(r.structure_tag);
      const isKia = struct.includes('KIA') && String(r.user_color) === 'white';
      const isKid =
        (struct.includes('KID') || struct.includes('Pirc')) && String(r.user_color) === 'black';
      if (!isKia && !isKid) continue;

      const puzzleId = `personal-drill-${r.id}`;
      const bestUci = String(r.best_uci || '');
      const item: HydratedDailyPuzzle = {
        id: puzzleId,
        system: isKia ? 'KIA' : 'KID',
        userColor: isKia ? 'white' : 'black',
        title: `Tu partida (#${r.move_number}) vs ${r.opponent_prev_san || 'rival'}`,
        theme: 'De tu Chess.com',
        eloRating: targetTrainingElo,
        pgn: '',
        fen: String(r.fen),
        bestSan: String(r.best_san),
        hintText: `En tu partida jugaste ${r.played_san} (-${(Number(r.cp_loss) / 100).toFixed(1)}). Encuentra la jugada ganadora.`,
        explanation: `En lugar de ${r.played_san}, ${r.best_san} mantenía o ganaba ventaja clara.`,
        arrows:
          bestUci.length >= 4
            ? [
                {
                  startSquare: bestUci.slice(0, 2),
                  endSquare: bestUci.slice(2, 4),
                  color: 'rgba(129, 182, 76, 0.92)',
                },
              ]
            : [],
        source: 'personal',
        gameId: String(r.game_id),
        solvedToday: solvedSet.has(puzzleId),
      };

      if (isKia && personalKia.length < 2) personalKia.push(item);
      if (isKid && personalKid.length < 2) personalKid.push(item);
    }

    // 4. Read Coach Memory weakness scores so daily puzzles adapt to what the user struggles with MOST!
    const memRes = await db.execute({
      sql: `SELECT topic_key, weakness_score FROM coach_memory WHERE username = ?`,
      args: [username],
    });
    const weaknessMap = new Map<string, number>();
    for (const r of memRes.rows) {
      weaknessMap.set(String(r.topic_key), Number(r.weakness_score));
    }

    // 5. Fill to 5 KID + 5 KIA prioritizing Coach Memory weaknesses + targetTrainingElo!
    const pickCurated = (system: 'KID' | 'KIA', needed: number): HydratedDailyPuzzle[] => {
      const pool = CURATED_DAILY_PUZZLES.filter((p) => p.system === system);
      // Prioritize puzzles matching high-weakness Coach Memory topics OR Opening->Middlegame transitions
      const highPriority = pool.filter(
        (p) => (p.memoryTopicKey && (weaknessMap.get(p.memoryTopicKey) ?? 0) >= 55) ||
               Math.abs(p.eloRating - targetTrainingElo) <= 220
      );
      const rest = pool.filter((p) => !highPriority.includes(p));
      const ordered = [
        ...seededShuffle(highPriority, `${todayKey}-${username}-${system}-${refreshSeed}`),
        ...seededShuffle(rest, `${todayKey}-${username}-${system}-rest-${refreshSeed}`),
      ];
      return ordered.slice(0, needed).map((p) => ({
        ...p,
        fen: pgnToFen(p.pgn),
        solvedToday: solvedSet.has(p.id),
      }));
    };

    const kidPuzzles = [...personalKid, ...pickCurated('KID', 5 - personalKid.length)];
    const kiaPuzzles = [...personalKia, ...pickCurated('KIA', 5 - personalKia.length)];

    return NextResponse.json({
      dateKey: todayKey,
      activeUsername: username,
      userCurrentElo,
      opponentAvgElo,
      targetTrainingElo,
      kidPuzzles,
      kiaPuzzles,
      kidSolved: kidPuzzles.filter((p) => p.solvedToday).length,
      kiaSolved: kiaPuzzles.filter((p) => p.solvedToday).length,
    });
  } catch (err) {
    console.error('GET /api/daily-puzzles error:', err);
    return NextResponse.json({ error: 'Error cargando puzzles diarios' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const puzzleId = String(body.puzzleId || '').trim();
    const system = body.system === 'KIA' ? 'KIA' : 'KID';
    const username = String(body.username || 'default').trim().toLowerCase() || 'default';
    const dateKey = new Date().toISOString().slice(0, 10);

    if (!puzzleId) {
      return NextResponse.json({ error: 'puzzleId requerido' }, { status: 400 });
    }

    const db = await ensureSchema();
    const now = Math.floor(Date.now() / 1000);
    await db.execute({
      sql: `INSERT OR REPLACE INTO daily_puzzle_completions (date_key, puzzle_id, username, system, solved, completed_at)
            VALUES (?, ?, ?, ?, 1, ?)`,
      args: [dateKey, puzzleId, username, system, now],
    });

    return NextResponse.json({ ok: true, dateKey, puzzleId });
  } catch (err) {
    console.error('POST /api/daily-puzzles error:', err);
    return NextResponse.json({ error: 'Error guardando puzzle diario' }, { status: 500 });
  }
}

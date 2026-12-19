import { NextRequest, NextResponse } from 'next/server';
import { Chess } from 'chess.js';
import { ensureSchema } from '@/lib/db';
import { fenToEpd } from '@/lib/chess-utils';

/**
 * Returns the player's real-time Elo profile:
 * - userCurrentElo (latest rating)
 * - opponentAvgElo (average rating of recent opponents)
 * - targetTrainingElo = opponentAvgElo + 200 (rounded to nearest 10)
 * - opponentBook: map of EPD -> weighted list of moves your actual Chess.com opponents play!
 */
export async function GET(req: NextRequest) {
  try {
    const db = await ensureSchema();
    const sp = req.nextUrl.searchParams;
    let username = sp.get('username')?.trim().toLowerCase() || '';

    if (!username) {
      const pRes = await db.execute(
        'SELECT username FROM players ORDER BY last_synced_at DESC LIMIT 1'
      );
      username = pRes.rows[0]?.username ? String(pRes.rows[0].username) : '';
    }

    if (!username) {
      return NextResponse.json({
        activeUsername: '',
        userCurrentElo: 1000,
        opponentAvgElo: 1000,
        targetTrainingElo: 1200,
        sampleSize: 0,
        opponentBook: {},
      });
    }

    const gamesRes = await db.execute({
      sql: `SELECT pgn, user_color, user_rating, opponent_rating, structure_tag
            FROM games
            WHERE username = ?
            ORDER BY end_time DESC
            LIMIT 60`,
      args: [username],
    });

    const rows = gamesRes.rows;
    const recentForElo = rows.slice(0, 30);
    const userCurrentElo = recentForElo[0] ? Number(recentForElo[0].user_rating) : 1000;
    const oppRatings = recentForElo
      .map((r) => Number(r.opponent_rating))
      .filter((n) => n > 100 && n < 3500);

    const opponentAvgElo =
      oppRatings.length > 0
        ? Math.round(oppRatings.reduce((a, b) => a + b, 0) / oppRatings.length)
        : userCurrentElo;

    const targetTrainingElo = Math.max(
      600,
      Math.min(2600, Math.round((opponentAvgElo + 200) / 10) * 10)
    );

    // Build personal Opponent Opening Book from first 14 plies of real games
    const bookCounts: Record<string, Record<string, number>> = {};
    for (const r of rows) {
      const userColor = String(r.user_color);
      const pgn = String(r.pgn);
      try {
        const chess = new Chess();
        chess.loadPgn(pgn);
        const hist = chess.history({ verbose: true }).slice(0, 14);
        const replay = new Chess();
        for (const m of hist) {
          const epdBefore = fenToEpd(replay.fen());
          const isOppMove =
            (userColor === 'white' && m.color === 'b') ||
            (userColor === 'black' && m.color === 'w');
          if (isOppMove) {
            const uci = `${m.from}${m.to}${m.promotion ?? ''}`;
            if (!bookCounts[epdBefore]) bookCounts[epdBefore] = {};
            bookCounts[epdBefore][uci] = (bookCounts[epdBefore][uci] || 0) + 1;
          }
          replay.move(m);
        }
      } catch {
        // skip malformed PGN
      }
    }

    const opponentBook: Record<string, { uci: string; weight: number }[]> = {};
    for (const [epd, movesMap] of Object.entries(bookCounts)) {
      opponentBook[epd] = Object.entries(movesMap)
        .map(([uci, weight]) => ({ uci, weight }))
        .sort((a, b) => b.weight - a.weight)
        .slice(0, 4);
    }

    return NextResponse.json({
      activeUsername: username,
      userCurrentElo,
      opponentAvgElo,
      targetTrainingElo,
      sampleSize: oppRatings.length,
      opponentBook,
    });
  } catch (err) {
    console.error('GET /api/adaptive-profile error:', err);
    return NextResponse.json(
      {
        userCurrentElo: 1000,
        opponentAvgElo: 1000,
        targetTrainingElo: 1200,
        sampleSize: 0,
        opponentBook: {},
      },
      { status: 200 }
    );
  }
}

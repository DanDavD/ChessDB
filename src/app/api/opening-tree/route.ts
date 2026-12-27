import { NextRequest, NextResponse } from 'next/server';
import { Chess } from 'chess.js';
import { ensureSchema } from '@/lib/db';
import { fenToEpd } from '@/lib/chess-utils';

/**
 * Real Opening Tree API:
 * Given a board FEN/EPD and userColor ('white' for KIA or 'black' for KID/Pirc),
 * inspects the first 16 plies of ALL synced games for the user and returns:
 * - Every move played from this exact position (whether it's the user's turn or opponent's turn!)
 * - Exact frequency %, winrate, wins/losses/draws
 * - Sample game ID to jump straight to Game Review
 */
export async function GET(req: NextRequest) {
  try {
    const db = await ensureSchema();
    const sp = req.nextUrl.searchParams;
    let username = sp.get('username')?.trim().toLowerCase() || '';
    const color = sp.get('color') === 'white' ? 'white' : 'black';
    const targetEpd =
      sp.get('epd')?.trim() ||
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';

    if (!username) {
      const pRes = await db.execute(
        'SELECT username FROM players ORDER BY last_synced_at DESC LIMIT 1'
      );
      username = pRes.rows[0]?.username ? String(pRes.rows[0].username) : '';
    }

    if (!username) {
      return NextResponse.json({ totalReached: 0, branches: [], isUserTurn: true });
    }

    const gamesRes = await db.execute({
      sql: `SELECT id, pgn, result, user_rating, opponent_rating
            FROM games
            WHERE username = ? AND user_color = ?
            ORDER BY end_time DESC
            LIMIT 250`,
      args: [username, color],
    });

    const map = new Map<
      string,
      {
        san: string;
        uci: string;
        games: number;
        wins: number;
        losses: number;
        draws: number;
        sampleGameId: string;
      }
    >();

    let totalReached = 0;

    for (const row of gamesRes.rows) {
      try {
        const c = new Chess();
        c.loadPgn(String(row.pgn));
        const hist = c.history({ verbose: true }).slice(0, 18);
        const replay = new Chess();
        for (const m of hist) {
          if (fenToEpd(replay.fen()) === targetEpd) {
            totalReached += 1;
            const uci = `${m.from}${m.to}${m.promotion ?? ''}`;
            const entry = map.get(uci) || {
              san: m.san,
              uci,
              games: 0,
              wins: 0,
              losses: 0,
              draws: 0,
              sampleGameId: String(row.id),
            };
            entry.games += 1;
            if (row.result === 'win') entry.wins += 1;
            else if (row.result === 'loss') entry.losses += 1;
            else entry.draws += 1;
            map.set(uci, entry);
            break;
          }
          replay.move(m);
        }
      } catch {
        // skip
      }
    }

    const turnChar = targetEpd.split(' ')[1] || 'w';
    const isUserTurn =
      (color === 'white' && turnChar === 'w') || (color === 'black' && turnChar === 'b');

    const branches = Array.from(map.values())
      .map((b) => ({
        ...b,
        pct: totalReached > 0 ? Math.round((b.games / totalReached) * 100) : 0,
        winRate: b.games > 0 ? Math.round((b.wins / b.games) * 100) : 0,
      }))
      .sort((a, b) => b.games - a.games);

    return NextResponse.json({
      activeUsername: username,
      color,
      totalReached,
      isUserTurn,
      branches,
    });
  } catch (err) {
    console.error('GET /api/opening-tree error:', err);
    return NextResponse.json({ error: 'Error calculando árbol de apertura' }, { status: 500 });
  }
}

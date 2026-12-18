import { NextRequest, NextResponse } from 'next/server';
import { ensureSchema } from '@/lib/db';
import { ensureOpeningsSeeded } from '@/lib/openings-seed';

export async function GET(req: NextRequest) {
  try {
    const db = await ensureSchema();
    await ensureOpeningsSeeded();

    const sp = req.nextUrl.searchParams;
    const username = sp.get('username')?.trim().toLowerCase() || '';
    const structure = sp.get('structure') || '';
    const opening = sp.get('opening') || '';
    const color = sp.get('color') || '';
    const result = sp.get('result') || '';
    const analyzed = sp.get('analyzed') || '';
    const search = sp.get('search')?.trim().toLowerCase() || '';
    const limit = Math.min(500, Math.max(1, Number(sp.get('limit') || 200)));

    const playersRes = await db.execute(
      'SELECT username, avatar, country, stats_json, last_synced_at FROM players ORDER BY last_synced_at DESC'
    );
    const players = playersRes.rows.map((r) => ({
      username: String(r.username),
      avatar: r.avatar ? String(r.avatar) : null,
      country: r.country ? String(r.country) : null,
      stats: r.stats_json ? JSON.parse(String(r.stats_json)) : null,
      lastSyncedAt: r.last_synced_at ? Number(r.last_synced_at) : null,
    }));

    const activeUsername = username || players[0]?.username || '';
    if (!activeUsername) {
      return NextResponse.json({
        activeUsername: '',
        players: [],
        games: [],
      });
    }

    const conditions: string[] = ['username = ?'];
    const args: (string | number)[] = [activeUsername];

    if (structure) {
      conditions.push('structure_tag = ?');
      args.push(structure);
    }
    if (opening) {
      conditions.push('opening_family = ?');
      args.push(opening);
    }
    if (color === 'white' || color === 'black') {
      conditions.push('user_color = ?');
      args.push(color);
    }
    if (result === 'win' || result === 'loss' || result === 'draw') {
      conditions.push('result = ?');
      args.push(result);
    }
    if (analyzed === 'yes') {
      conditions.push('analyzed_at IS NOT NULL');
    } else if (analyzed === 'no') {
      conditions.push('analyzed_at IS NULL');
    }
    if (search) {
      conditions.push(
        '(LOWER(opponent_username) LIKE ? OR LOWER(opening_name) LIKE ? OR LOWER(opening_family) LIKE ? OR LOWER(eco) LIKE ?)'
      );
      const q = `%${search}%`;
      args.push(q, q, q, q);
    }

    args.push(limit);

    const gamesRes = await db.execute({
      sql: `SELECT id, username, url, pgn, time_class, time_control, end_time, rated,
                   user_color, user_rating, opponent_username, opponent_rating,
                   result, termination, eco, opening_name, opening_family, structure_tag,
                   chesscom_accuracy, sf_accuracy, blunders_count, mistakes_count,
                   inaccuracies_count, moves_count, analyzed_at
            FROM games
            WHERE ${conditions.join(' AND ')}
            ORDER BY end_time DESC
            LIMIT ?`,
      args,
    });

    const games = gamesRes.rows.map((r) => ({
      id: String(r.id),
      username: String(r.username),
      url: String(r.url),
      pgn: String(r.pgn),
      timeClass: String(r.time_class),
      timeControl: String(r.time_control),
      endTime: Number(r.end_time),
      rated: Boolean(r.rated),
      userColor: String(r.user_color) as 'white' | 'black',
      userRating: Number(r.user_rating),
      opponentUsername: String(r.opponent_username),
      opponentRating: Number(r.opponent_rating),
      result: String(r.result) as 'win' | 'loss' | 'draw',
      termination: String(r.termination),
      eco: String(r.eco),
      openingName: String(r.opening_name),
      openingFamily: String(r.opening_family),
      structureTag: String(r.structure_tag),
      chesscomAccuracy: r.chesscom_accuracy !== null ? Number(r.chesscom_accuracy) : null,
      sfAccuracy: r.sf_accuracy !== null ? Number(r.sf_accuracy) : null,
      blundersCount: Number(r.blunders_count),
      mistakesCount: Number(r.mistakes_count),
      inaccuraciesCount: Number(r.inaccuracies_count),
      movesCount: Number(r.moves_count),
      analyzedAt: r.analyzed_at !== null ? Number(r.analyzed_at) : null,
    }));

    return NextResponse.json({
      activeUsername,
      players,
      games,
    });
  } catch (err) {
    console.error('GET /api/games error:', err);
    return NextResponse.json({ error: 'Error al cargar partidas' }, { status: 500 });
  }
}

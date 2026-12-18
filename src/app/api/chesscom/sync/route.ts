import { NextRequest, NextResponse } from 'next/server';
import { Chess } from 'chess.js';
import { ensureSchema } from '@/lib/db';
import { ensureOpeningsSeeded } from '@/lib/openings-seed';
import { detectStructureTag, extractOpeningFamily, fenToEpd } from '@/lib/chess-utils';

const CHESSCOM_HEADERS = {
  'User-Agent': 'ChessCoachPersonalApp/1.0 (https://github.com/local/chess-coach)',
  Accept: 'application/json',
};

interface ChessComGame {
  url: string;
  pgn?: string;
  time_control?: string;
  end_time: number;
  rated?: boolean;
  uuid?: string;
  time_class?: string;
  rules?: string;
  eco?: string;
  accuracies?: {
    white?: number;
    black?: number;
  };
  white: {
    rating: number;
    result: string;
    username: string;
  };
  black: {
    rating: number;
    result: string;
    username: string;
  };
}

function mapChessComResult(rawResult: string): { result: 'win' | 'loss' | 'draw'; termination: string } {
  const r = (rawResult || '').toLowerCase();
  if (r === 'win') return { result: 'win', termination: 'win' };
  const draws = new Set([
    'agreed',
    'repetition',
    'stalemate',
    'insufficient',
    '50move',
    'timevsinsufficient',
  ]);
  if (draws.has(r)) return { result: 'draw', termination: r };
  return { result: 'loss', termination: r || 'loss' };
}

function deriveTermination(pgn: string, userRaw: string, oppRaw: string): string {
  const combined = `${userRaw} ${oppRaw}`.toLowerCase();
  if (combined.includes('checkmated')) return 'Checkmate';
  if (combined.includes('resigned')) return 'Resignation';
  if (combined.includes('timeout')) return 'Timeout';
  if (combined.includes('abandoned')) return 'Abandoned';
  if (combined.includes('stalemate')) return 'Stalemate';
  if (combined.includes('repetition')) return 'Repetition';
  if (combined.includes('insufficient')) return 'Insufficient';
  if (combined.includes('agreed')) return 'Draw Agreed';

  const termMatch = pgn.match(/\[Termination\s+"([^"]+)"\]/i);
  if (termMatch) {
    const t = termMatch[1].toLowerCase();
    if (t.includes('checkmate')) return 'Checkmate';
    if (t.includes('resignation')) return 'Resignation';
    if (t.includes('time')) return 'Timeout';
    if (t.includes('abandoned')) return 'Abandoned';
    if (t.includes('stalemate')) return 'Stalemate';
    if (t.includes('repetition')) return 'Repetition';
    if (t.includes('agreement')) return 'Draw Agreed';
  }
  return 'Game Over';
}

function parseOpeningFromUrl(ecoUrl?: string): string | null {
  if (!ecoUrl) return null;
  const slug = ecoUrl.split('/openings/')[1];
  if (!slug) return null;
  const cleaned = slug
    .replace(/-\d+\..*$/, '')
    .replace(/-/g, ' ')
    .trim();
  return cleaned || null;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const rawUsername = String(body.username || '').trim().toLowerCase();
    const months = Math.max(1, Math.min(24, Number(body.months ?? 6)));

    if (!rawUsername || !/^[a-z0-9_-]{2,32}$/i.test(rawUsername)) {
      return NextResponse.json(
        { error: 'Ingresa un nombre de usuario válido de Chess.com.' },
        { status: 400 }
      );
    }

    const db = await ensureSchema();
    const openingsInDb = await ensureOpeningsSeeded();

    // Load opening EPD lookup map for fast transposition-aware classification
    const openingRows = await db.execute('SELECT eco, name, family, epd, ply_count FROM openings');
    const epdMap = new Map<string, { eco: string; name: string; family: string; plyCount: number }>();
    for (const row of openingRows.rows) {
      const epd = String(row.epd);
      const plyCount = Number(row.ply_count);
      const existing = epdMap.get(epd);
      if (!existing || plyCount > existing.plyCount) {
        epdMap.set(epd, {
          eco: String(row.eco),
          name: String(row.name),
          family: String(row.family),
          plyCount,
        });
      }
    }

    // 1. Fetch profile
    const profileRes = await fetch(`https://api.chess.com/pub/player/${encodeURIComponent(rawUsername)}`, {
      headers: CHESSCOM_HEADERS,
      cache: 'no-store',
    });
    if (!profileRes.ok) {
      return NextResponse.json(
        { error: `No se encontró el usuario "${rawUsername}" en Chess.com (HTTP ${profileRes.status}).` },
        { status: profileRes.status === 404 ? 404 : 502 }
      );
    }
    const profile = await profileRes.json();

    // 2. Fetch stats & archives in parallel
    const [statsRes, archivesRes] = await Promise.all([
      fetch(`https://api.chess.com/pub/player/${encodeURIComponent(rawUsername)}/stats`, {
        headers: CHESSCOM_HEADERS,
        cache: 'no-store',
      }),
      fetch(`https://api.chess.com/pub/player/${encodeURIComponent(rawUsername)}/games/archives`, {
        headers: CHESSCOM_HEADERS,
        cache: 'no-store',
      }),
    ]);

    const stats = statsRes.ok ? await statsRes.json() : null;
    const archivesData = archivesRes.ok ? await archivesRes.json() : { archives: [] };
    const archives: string[] = Array.isArray(archivesData.archives)
      ? archivesData.archives.slice(-months)
      : [];

    // 3. Upsert player
    const now = Math.floor(Date.now() / 1000);
    await db.execute({
      sql: `INSERT INTO players (username, avatar, country, stats_json, last_synced_at, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(username) DO UPDATE SET
              avatar = excluded.avatar,
              country = excluded.country,
              stats_json = excluded.stats_json,
              last_synced_at = excluded.last_synced_at`,
      args: [
        rawUsername,
        profile.avatar ?? null,
        profile.country ? String(profile.country).split('/').pop() ?? null : null,
        stats ? JSON.stringify(stats) : null,
        now,
        now,
      ],
    });

    // Existing game IDs to measure newly added games
    const existingRes = await db.execute({
      sql: 'SELECT id FROM games WHERE username = ?',
      args: [rawUsername],
    });
    const existingIds = new Set(existingRes.rows.map((r) => String(r.id)));

    let fetchedCount = 0;
    let newGamesCount = 0;

    // 4. Download monthly archives (newest first)
    const reversedArchives = [...archives].reverse();
    for (const archiveUrl of reversedArchives) {
      const res = await fetch(archiveUrl, { headers: CHESSCOM_HEADERS, cache: 'no-store' });
      if (!res.ok) continue;
      const data = await res.json();
      const games: ChessComGame[] = Array.isArray(data.games) ? data.games : [];

      const batchStatements: { sql: string; args: (string | number | null)[] }[] = [];

      for (const g of games) {
        if (g.rules && g.rules !== 'chess') continue;
        if (!g.pgn || !g.url) continue;

        const isWhite = g.white.username.toLowerCase() === rawUsername;
        const userColor: 'white' | 'black' = isWhite ? 'white' : 'black';
        const userSide = isWhite ? g.white : g.black;
        const oppSide = isWhite ? g.black : g.white;

        const { result } = mapChessComResult(userSide.result);
        const termination = deriveTermination(g.pgn, userSide.result, oppSide.result);

        // Parse PGN to match deepest ECO opening and count moves
        let matchedOpening: { eco: string; name: string; family: string } | null = null;
        let movesCount = 0;
        try {
          const chess = new Chess();
          chess.loadPgn(g.pgn);
          const history = chess.history();
          movesCount = Math.ceil(history.length / 2);

          const replay = new Chess();
          const maxCheck = Math.min(history.length, 24);
          for (let i = 0; i < maxCheck; i++) {
            replay.move(history[i]);
            const epd = fenToEpd(replay.fen());
            const found = epdMap.get(epd);
            if (found) {
              matchedOpening = found;
            }
          }
        } catch {
          // keep fallback metadata
        }

        const pgnEcoMatch = g.pgn.match(/\[ECO\s+"([^"]+)"\]/);
        const pgnEcoUrlMatch = g.pgn.match(/\[ECOUrl\s+"([^"]+)"\]/);
        const fallbackName = parseOpeningFromUrl(g.eco || pgnEcoUrlMatch?.[1]) || 'Unknown Opening';

        const eco = matchedOpening?.eco || pgnEcoMatch?.[1] || '';
        const openingName = matchedOpening?.name || fallbackName;
        const openingFamily = matchedOpening?.family || extractOpeningFamily(openingName);
        const structureTag = detectStructureTag(g.pgn, userColor, openingFamily);

        const gameId =
          g.uuid ||
          g.url
            .replace(/^https?:\/\//, '')
            .replace(/[^a-zA-Z0-9_-]/g, '_');

        const chesscomAccuracy = isWhite
          ? (g.accuracies?.white ?? null)
          : (g.accuracies?.black ?? null);

        if (!existingIds.has(gameId)) {
          newGamesCount += 1;
          existingIds.add(gameId);
        }
        fetchedCount += 1;

        batchStatements.push({
          sql: `INSERT INTO games (
                  id, username, url, pgn, time_class, time_control, end_time, rated,
                  user_color, user_rating, opponent_username, opponent_rating,
                  result, termination, eco, opening_name, opening_family, structure_tag,
                  chesscom_accuracy, moves_count
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                  chesscom_accuracy = COALESCE(excluded.chesscom_accuracy, games.chesscom_accuracy),
                  eco = excluded.eco,
                  opening_name = excluded.opening_name,
                  opening_family = excluded.opening_family,
                  structure_tag = excluded.structure_tag,
                  moves_count = excluded.moves_count`,
          args: [
            gameId,
            rawUsername,
            g.url,
            g.pgn,
            g.time_class || 'rapid',
            g.time_control || '',
            g.end_time,
            g.rated === false ? 0 : 1,
            userColor,
            userSide.rating,
            oppSide.username,
            oppSide.rating,
            result,
            termination,
            eco,
            openingName,
            openingFamily,
            structureTag,
            chesscomAccuracy,
            movesCount,
          ],
        });
      }

      if (batchStatements.length > 0) {
        const chunkSize = 100;
        for (let i = 0; i < batchStatements.length; i += chunkSize) {
          await db.batch(batchStatements.slice(i, i + chunkSize), 'write');
        }
      }
    }

    const totalRes = await db.execute({
      sql: 'SELECT COUNT(*) as cnt FROM games WHERE username = ?',
      args: [rawUsername],
    });

    return NextResponse.json({
      ok: true,
      username: rawUsername,
      displayName: profile.username || rawUsername,
      avatar: profile.avatar ?? null,
      stats,
      archivesChecked: archives.length,
      fetchedCount,
      newGamesCount,
      totalGamesCount: Number(totalRes.rows[0]?.cnt ?? 0),
      openingsInDb,
    });
  } catch (err) {
    console.error('Chess.com sync error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Error sincronizando con Chess.com' },
      { status: 500 }
    );
  }
}

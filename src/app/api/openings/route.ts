import { NextRequest, NextResponse } from 'next/server';
import { ensureSchema } from '@/lib/db';
import { ensureOpeningsSeeded } from '@/lib/openings-seed';

export async function GET(req: NextRequest) {
  try {
    const db = await ensureSchema();
    const totalCount = await ensureOpeningsSeeded();

    const sp = req.nextUrl.searchParams;
    const q = sp.get('q')?.trim().toLowerCase() || '';
    const epd = sp.get('epd')?.trim() || '';
    const uciPrefix = sp.get('uciPrefix')?.trim() || '';
    const username = sp.get('username')?.trim().toLowerCase() || '';
    const limit = Math.min(100, Math.max(1, Number(sp.get('limit') || 40)));

    // 1. Exact position match + continuations + personal stats from this position
    if (epd) {
      const exactRes = await db.execute({
        sql: 'SELECT id, eco, name, family, pgn, epd, uci, ply_count FROM openings WHERE epd = ? ORDER BY ply_count ASC LIMIT 5',
        args: [epd],
      });

      const continuationsRes = uciPrefix
        ? await db.execute({
            sql: `SELECT id, eco, name, family, pgn, epd, uci, ply_count
                  FROM openings
                  WHERE uci LIKE ? AND uci != ?
                  ORDER BY ply_count ASC
                  LIMIT 100`,
            args: [`${uciPrefix} %`, uciPrefix],
          })
        : await db.execute({
            sql: `SELECT id, eco, name, family, pgn, epd, uci, ply_count
                  FROM openings
                  WHERE ply_count <= 2
                  ORDER BY ply_count ASC, eco ASC
                  LIMIT 100`,
            args: [],
          });

      // Aggregate next book moves directly from our local 3,865-opening ECO DB
      const nextMoveCounts = new Map<string, { uci: string; linesCount: number; sampleName: string; sampleEco: string }>();
      const prefixLen = uciPrefix ? uciPrefix.split(' ').length : 0;
      for (const r of continuationsRes.rows) {
        const ucis = String(r.uci).split(' ');
        const nextUci = ucis[prefixLen];
        if (!nextUci) continue;
        const entry = nextMoveCounts.get(nextUci);
        if (entry) {
          entry.linesCount += 1;
        } else {
          nextMoveCounts.set(nextUci, {
            uci: nextUci,
            linesCount: 1,
            sampleName: String(r.name),
            sampleEco: String(r.eco),
          });
        }
      }
      const nextBookMoves = Array.from(nextMoveCounts.values())
        .sort((a, b) => b.linesCount - a.linesCount)
        .slice(0, 10);

      // Personal moves played from this exact position across analyzed games!
      let personalStats: {
        san: string;
        uci: string;
        games: number;
        wins: number;
        losses: number;
        draws: number;
        avgCpLoss: number;
        blunders: number;
      }[] = [];

      if (username) {
        const personalRes = await db.execute({
          sql: `SELECT
                  m.san AS san,
                  m.uci AS uci,
                  COUNT(*) AS games,
                  SUM(CASE WHEN g.result = 'win' THEN 1 ELSE 0 END) AS wins,
                  SUM(CASE WHEN g.result = 'loss' THEN 1 ELSE 0 END) AS losses,
                  SUM(CASE WHEN g.result = 'draw' THEN 1 ELSE 0 END) AS draws,
                  ROUND(AVG(m.cp_loss), 1) AS avg_cp_loss,
                  SUM(CASE WHEN m.classification = 'blunder' THEN 1 ELSE 0 END) AS blunders
                FROM game_moves m
                JOIN games g ON g.id = m.game_id
                WHERE g.username = ?
                  AND m.fen_before LIKE ?
                GROUP BY m.san, m.uci
                ORDER BY games DESC
                LIMIT 15`,
          args: [username, `${epd}%`],
        });

        personalStats = personalRes.rows.map((r) => ({
          san: String(r.san),
          uci: String(r.uci),
          games: Number(r.games),
          wins: Number(r.wins),
          losses: Number(r.losses),
          draws: Number(r.draws),
          avgCpLoss: Number(r.avg_cp_loss),
          blunders: Number(r.blunders),
        }));
      }

      return NextResponse.json({
        totalCount,
        exactMatch: exactRes.rows[0]
          ? {
              id: Number(exactRes.rows[0].id),
              eco: String(exactRes.rows[0].eco),
              name: String(exactRes.rows[0].name),
              family: String(exactRes.rows[0].family),
              pgn: String(exactRes.rows[0].pgn),
              epd: String(exactRes.rows[0].epd),
              uci: String(exactRes.rows[0].uci),
              plyCount: Number(exactRes.rows[0].ply_count),
            }
          : null,
        continuations: continuationsRes.rows.slice(0, 25).map((r) => ({
          id: Number(r.id),
          eco: String(r.eco),
          name: String(r.name),
          family: String(r.family),
          pgn: String(r.pgn),
          epd: String(r.epd),
          uci: String(r.uci),
          plyCount: Number(r.ply_count),
        })),
        nextBookMoves,
        personalStats,
      });
    }

    // 2. Search mode
    const res = q
      ? await db.execute({
          sql: `SELECT id, eco, name, family, pgn, epd, uci, ply_count
                FROM openings
                WHERE LOWER(name) LIKE ? OR LOWER(eco) LIKE ? OR LOWER(pgn) LIKE ?
                ORDER BY ply_count ASC, eco ASC
                LIMIT ?`,
          args: [`%${q}%`, `%${q}%`, `%${q}%`, limit],
        })
      : await db.execute({
          sql: `SELECT id, eco, name, family, pgn, epd, uci, ply_count
                FROM openings
                WHERE family IN ('King''s Indian Defense', 'King''s Indian Attack', 'Pirc Defense', 'Réti Opening')
                ORDER BY ply_count ASC, eco ASC
                LIMIT ?`,
          args: [limit],
        });

    return NextResponse.json({
      totalCount,
      openings: res.rows.map((r) => ({
        id: Number(r.id),
        eco: String(r.eco),
        name: String(r.name),
        family: String(r.family),
        pgn: String(r.pgn),
        epd: String(r.epd),
        uci: String(r.uci),
        plyCount: Number(r.ply_count),
      })),
    });
  } catch (err) {
    console.error('GET /api/openings error:', err);
    return NextResponse.json({ error: 'Error consultando base de aperturas' }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { ensureSchema } from '@/lib/db';
import { fenToEpd } from '@/lib/chess-utils';
import type { GameMoveRecord } from '@/lib/types';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const {
      sfAccuracy,
      blundersCount,
      mistakesCount,
      inaccuraciesCount,
      moves,
    } = body as {
      sfAccuracy: number;
      blundersCount: number;
      mistakesCount: number;
      inaccuraciesCount: number;
      moves: GameMoveRecord[];
    };

    if (!Array.isArray(moves) || moves.length === 0) {
      return NextResponse.json({ error: 'No moves provided' }, { status: 400 });
    }

    const db = await ensureSchema();
    const gameRes = await db.execute({
      sql: `SELECT id, username, user_color, opening_name, opening_family, structure_tag,
                   opponent_username, end_time
            FROM games WHERE id = ?`,
      args: [id],
    });
    if (gameRes.rows.length === 0) {
      return NextResponse.json({ error: 'Partida no encontrada' }, { status: 404 });
    }
    const g = gameRes.rows[0];
    const now = Math.floor(Date.now() / 1000);

    // Clear previous moves & drills for this game so re-analysis stays clean
    await db.batch(
      [
        { sql: 'DELETE FROM drills WHERE game_id = ?', args: [id] },
        { sql: 'DELETE FROM game_moves WHERE game_id = ?', args: [id] },
      ],
      'write'
    );

    // Insert analyzed moves
    const moveInserts = moves.map((m) => ({
      sql: `INSERT INTO game_moves (
              game_id, ply, move_number, color, san, uci, fen_before, fen_after, epd_after,
              opponent_prev_san, opponent_prev_uci, eval_before, eval_after,
              mate_before, mate_after, best_move_uci, best_move_san, pv_uci,
              cp_loss, win_pct_before, win_pct_after, win_pct_loss,
              classification, phase, clock_seconds, is_user_move
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        id,
        m.ply,
        m.moveNumber,
        m.color,
        m.san,
        m.uci,
        m.fenBefore,
        m.fenAfter,
        m.epdAfter || fenToEpd(m.fenAfter),
        m.opponentPrevSan ?? null,
        m.opponentPrevUci ?? null,
        m.evalBefore,
        m.evalAfter,
        m.mateBefore ?? null,
        m.mateAfter ?? null,
        m.bestMoveUci ?? null,
        m.bestMoveSan ?? null,
        m.pvUci ?? null,
        m.cpLoss,
        m.winPctBefore,
        m.winPctAfter,
        m.winPctLoss,
        m.classification,
        m.phase,
        m.clockSeconds ?? null,
        m.isUserMove ? 1 : 0,
      ],
    }));

    await db.batch(moveInserts, 'write');

    // Update game summary
    await db.execute({
      sql: `UPDATE games
            SET sf_accuracy = ?,
                blunders_count = ?,
                mistakes_count = ?,
                inaccuracies_count = ?,
                analyzed_at = ?
            WHERE id = ?`,
      args: [
        Number(sfAccuracy.toFixed(1)),
        blundersCount,
        mistakesCount,
        inaccuraciesCount,
        now,
        id,
      ],
    });

    // Fetch inserted user mistakes & blunders to auto-generate personal training drills
    const insertedRes = await db.execute({
      sql: `SELECT id, move_number, fen_before, opponent_prev_san, opponent_prev_uci,
                   san, best_move_san, best_move_uci, pv_uci, eval_before, eval_after,
                   cp_loss, classification, phase
            FROM game_moves
            WHERE game_id = ?
              AND is_user_move = 1
              AND classification IN ('blunder', 'mistake')
              AND best_move_uci IS NOT NULL
              AND best_move_san IS NOT NULL`,
      args: [id],
    });

    const drillInserts = insertedRes.rows.map((row) => ({
      sql: `INSERT OR IGNORE INTO drills (
              move_id, game_id, username, fen, epd, user_color, move_number,
              opponent_prev_san, opponent_prev_uci, played_san, best_san, best_uci,
              pv_uci, eval_before, eval_after, cp_loss, classification,
              opening_name, opening_family, structure_tag, phase,
              opponent_username, game_end_time, next_review_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        Number(row.id),
        id,
        String(g.username),
        String(row.fen_before),
        fenToEpd(String(row.fen_before)),
        String(g.user_color),
        Number(row.move_number),
        row.opponent_prev_san ? String(row.opponent_prev_san) : null,
        row.opponent_prev_uci ? String(row.opponent_prev_uci) : null,
        String(row.san),
        String(row.best_move_san),
        String(row.best_move_uci),
        row.pv_uci ? String(row.pv_uci) : null,
        Number(row.eval_before),
        Number(row.eval_after),
        Number(row.cp_loss),
        String(row.classification),
        String(g.opening_name),
        String(g.opening_family),
        String(g.structure_tag),
        String(row.phase),
        String(g.opponent_username),
        Number(g.end_time),
        0,
      ],
    }));

    if (drillInserts.length > 0) {
      await db.batch(drillInserts, 'write');
    }

    return NextResponse.json({
      ok: true,
      gameId: id,
      drillsCreated: drillInserts.length,
    });
  } catch (err) {
    console.error('POST /api/games/[id]/analysis error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Error guardando análisis' },
      { status: 500 }
    );
  }
}

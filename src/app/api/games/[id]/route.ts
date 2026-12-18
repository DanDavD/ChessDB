import { NextRequest, NextResponse } from 'next/server';
import { ensureSchema } from '@/lib/db';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const db = await ensureSchema();

    const gameRes = await db.execute({
      sql: 'SELECT * FROM games WHERE id = ?',
      args: [id],
    });
    if (gameRes.rows.length === 0) {
      return NextResponse.json({ error: 'Partida no encontrada' }, { status: 404 });
    }
    const r = gameRes.rows[0];
    const game = {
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
    };

    const movesRes = await db.execute({
      sql: 'SELECT * FROM game_moves WHERE game_id = ? ORDER BY ply ASC',
      args: [id],
    });

    const moves = movesRes.rows.map((m) => ({
      id: Number(m.id),
      gameId: String(m.game_id),
      ply: Number(m.ply),
      moveNumber: Number(m.move_number),
      color: String(m.color) as 'w' | 'b',
      san: String(m.san),
      uci: String(m.uci),
      fenBefore: String(m.fen_before),
      fenAfter: String(m.fen_after),
      epdAfter: String(m.epd_after),
      opponentPrevSan: m.opponent_prev_san ? String(m.opponent_prev_san) : null,
      opponentPrevUci: m.opponent_prev_uci ? String(m.opponent_prev_uci) : null,
      evalBefore: Number(m.eval_before),
      evalAfter: Number(m.eval_after),
      mateBefore: m.mate_before !== null ? Number(m.mate_before) : null,
      mateAfter: m.mate_after !== null ? Number(m.mate_after) : null,
      bestMoveUci: m.best_move_uci ? String(m.best_move_uci) : null,
      bestMoveSan: m.best_move_san ? String(m.best_move_san) : null,
      pvUci: m.pv_uci ? String(m.pv_uci) : null,
      cpLoss: Number(m.cp_loss),
      winPctBefore: Number(m.win_pct_before),
      winPctAfter: Number(m.win_pct_after),
      winPctLoss: Number(m.win_pct_loss),
      classification: String(m.classification),
      phase: String(m.phase),
      clockSeconds: m.clock_seconds !== null ? Number(m.clock_seconds) : null,
      isUserMove: Boolean(m.is_user_move),
    }));

    return NextResponse.json({ game, moves });
  } catch (err) {
    console.error('GET /api/games/[id] error:', err);
    return NextResponse.json({ error: 'Error al cargar partida' }, { status: 500 });
  }
}

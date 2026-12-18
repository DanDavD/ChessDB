import { NextRequest, NextResponse } from 'next/server';
import { ensureSchema } from '@/lib/db';

export async function GET(req: NextRequest) {
  try {
    const db = await ensureSchema();
    const sp = req.nextUrl.searchParams;
    const rawUser = sp.get('username')?.trim().toLowerCase() || '';
    const structure = sp.get('structure') || '';
    const color = sp.get('color') || '';
    const phase = sp.get('phase') || '';
    const opponentMove = sp.get('opponentMove') || '';
    const classification = sp.get('classification') || '';
    const dueOnly = sp.get('dueOnly') === 'true';

    let username = rawUser;
    if (!username) {
      const pRes = await db.execute(
        'SELECT username FROM players ORDER BY last_synced_at DESC LIMIT 1'
      );
      username = pRes.rows[0]?.username ? String(pRes.rows[0].username) : '';
    }

    if (!username) {
      return NextResponse.json({ activeUsername: '', drills: [], filters: {} });
    }

    const conds = ['username = ?'];
    const args: (string | number)[] = [username];

    if (structure) {
      conds.push('structure_tag = ?');
      args.push(structure);
    }
    if (color === 'white' || color === 'black') {
      conds.push('user_color = ?');
      args.push(color);
    }
    if (phase === 'opening' || phase === 'middlegame' || phase === 'endgame') {
      conds.push('phase = ?');
      args.push(phase);
    }
    if (opponentMove) {
      conds.push('opponent_prev_san = ?');
      args.push(opponentMove);
    }
    if (classification === 'blunder' || classification === 'mistake') {
      conds.push('classification = ?');
      args.push(classification);
    }
    if (dueOnly) {
      conds.push('next_review_at <= ?');
      args.push(Math.floor(Date.now() / 1000));
    }

    const res = await db.execute({
      sql: `SELECT * FROM drills
            WHERE ${conds.join(' AND ')}
            ORDER BY next_review_at ASC, cp_loss DESC
            LIMIT 200`,
      args,
    });

    const drills = res.rows.map((r) => ({
      id: Number(r.id),
      moveId: Number(r.move_id),
      gameId: String(r.game_id),
      username: String(r.username),
      fen: String(r.fen),
      epd: String(r.epd),
      userColor: String(r.user_color) as 'white' | 'black',
      moveNumber: Number(r.move_number),
      opponentPrevSan: r.opponent_prev_san ? String(r.opponent_prev_san) : null,
      opponentPrevUci: r.opponent_prev_uci ? String(r.opponent_prev_uci) : null,
      playedSan: String(r.played_san),
      bestSan: String(r.best_san),
      bestUci: String(r.best_uci),
      pvUci: r.pv_uci ? String(r.pv_uci) : null,
      evalBefore: Number(r.eval_before),
      evalAfter: Number(r.eval_after),
      cpLoss: Number(r.cp_loss),
      classification: String(r.classification),
      openingName: String(r.opening_name),
      openingFamily: String(r.opening_family),
      structureTag: String(r.structure_tag),
      phase: String(r.phase),
      opponentUsername: String(r.opponent_username),
      gameEndTime: Number(r.game_end_time),
      attempts: Number(r.attempts),
      solvedCount: Number(r.solved_count),
      streak: Number(r.streak),
      nextReviewAt: Number(r.next_review_at),
      lastPracticedAt: r.last_practiced_at !== null ? Number(r.last_practiced_at) : null,
    }));

    const structRes = await db.execute({
      sql: `SELECT structure_tag, COUNT(*) as cnt FROM drills WHERE username = ? GROUP BY structure_tag ORDER BY cnt DESC`,
      args: [username],
    });
    const oppMovesRes = await db.execute({
      sql: `SELECT opponent_prev_san, COUNT(*) as cnt FROM drills WHERE username = ? AND opponent_prev_san IS NOT NULL GROUP BY opponent_prev_san ORDER BY cnt DESC LIMIT 25`,
      args: [username],
    });

    return NextResponse.json({
      activeUsername: username,
      drills,
      filters: {
        structures: structRes.rows.map((r) => ({
          tag: String(r.structure_tag),
          count: Number(r.cnt),
        })),
        opponentMoves: oppMovesRes.rows.map((r) => ({
          move: String(r.opponent_prev_san),
          count: Number(r.cnt),
        })),
      },
    });
  } catch (err) {
    console.error('GET /api/drills error:', err);
    return NextResponse.json({ error: 'Error cargando ejercicios' }, { status: 500 });
  }
}

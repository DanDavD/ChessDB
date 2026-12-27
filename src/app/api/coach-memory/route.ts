import { NextRequest, NextResponse } from 'next/server';
import { ensureSchema } from '@/lib/db';
import { rebuildAndGetCoachMemory, recordCoachMemoryEvent } from '@/lib/player-memory';

export async function GET(req: NextRequest) {
  try {
    const db = await ensureSchema();
    let username = req.nextUrl.searchParams.get('username')?.trim().toLowerCase() || '';
    if (!username) {
      const pRes = await db.execute(
        'SELECT username FROM players ORDER BY last_synced_at DESC LIMIT 1'
      );
      username = pRes.rows[0]?.username ? String(pRes.rows[0].username) : '';
    }
    if (!username) {
      return NextResponse.json({
        activeUsername: '',
        weaknesses: [],
        strengths: [],
        summaryText: '',
        recentSims: [],
      });
    }

    const memory = await rebuildAndGetCoachMemory(username);

    const simsRes = await db.execute({
      sql: `SELECT id, system, user_color, opponent_setup, accuracy, final_eval_cp, mistakes, moves_played, created_at
            FROM opening_sim_runs
            WHERE username = ?
            ORDER BY created_at DESC
            LIMIT 10`,
      args: [username],
    });

    const recentSims = simsRes.rows.map((r) => ({
      id: Number(r.id),
      system: String(r.system),
      userColor: String(r.user_color),
      opponentSetup: String(r.opponent_setup),
      accuracy: Number(r.accuracy),
      finalEvalCp: Number(r.final_eval_cp),
      mistakes: Number(r.mistakes),
      movesPlayed: Number(r.moves_played),
      createdAt: Number(r.created_at),
    }));

    return NextResponse.json({
      activeUsername: username,
      ...memory,
      recentSims,
    });
  } catch (err) {
    console.error('GET /api/coach-memory error:', err);
    return NextResponse.json({ error: 'Error cargando memoria del Coach' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const db = await ensureSchema();

    if (body.type === 'sim_run') {
      const username = String(body.username || 'default').trim().toLowerCase() || 'default';
      const now = Math.floor(Date.now() / 1000);
      await db.execute({
        sql: `INSERT INTO opening_sim_runs (
                username, system, user_color, opponent_setup, accuracy,
                final_eval_cp, mistakes, moves_played, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          username,
          String(body.system || 'KID'),
          body.userColor === 'white' ? 'white' : 'black',
          String(body.opponentSetup || 'Simulador'),
          Number(body.accuracy ?? 0),
          Number(body.finalEvalCp ?? 0),
          Number(body.mistakes ?? 0),
          Number(body.movesPlayed ?? 0),
          now,
        ],
      });

      if (body.topicKey) {
        await recordCoachMemoryEvent({
          username,
          topicKey: String(body.topicKey),
          topicLabel: String(body.opponentSetup || body.topicKey),
          system: String(body.system || 'KID'),
          category: 'sim_drill',
          success: Number(body.accuracy ?? 0) >= 80 && Number(body.mistakes ?? 0) <= 1,
          note: `Simulador: ${body.accuracy}% (${body.mistakes} errores)`,
        });
      }

      return NextResponse.json({ ok: true });
    }

    await recordCoachMemoryEvent({
      username: String(body.username || 'default'),
      topicKey: String(body.topicKey || 'general'),
      topicLabel: String(body.topicLabel || 'Patrón'),
      system: String(body.system || 'KID'),
      category: body.category || 'sim_drill',
      success: Boolean(body.success),
      note: body.note ? String(body.note) : '',
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('POST /api/coach-memory error:', err);
    return NextResponse.json({ error: 'Error actualizando memoria' }, { status: 500 });
  }
}

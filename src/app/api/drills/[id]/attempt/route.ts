import { NextRequest, NextResponse } from 'next/server';
import { ensureSchema } from '@/lib/db';

const SRS_INTERVALS_DAYS = [1, 3, 7, 14, 30];

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const solved = Boolean(body.solved);

    const db = await ensureSchema();
    const existingRes = await db.execute({
      sql: 'SELECT attempts, solved_count, streak FROM drills WHERE id = ?',
      args: [Number(id)],
    });
    if (existingRes.rows.length === 0) {
      return NextResponse.json({ error: 'Ejercicio no encontrado' }, { status: 404 });
    }

    const row = existingRes.rows[0];
    const now = Math.floor(Date.now() / 1000);
    const attempts = Number(row.attempts) + 1;
    const solvedCount = Number(row.solved_count) + (solved ? 1 : 0);
    const streak = solved ? Number(row.streak) + 1 : 0;

    const intervalDays = solved
      ? SRS_INTERVALS_DAYS[Math.min(streak - 1, SRS_INTERVALS_DAYS.length - 1)]
      : 0;
    const nextReviewAt = solved ? now + intervalDays * 86400 : now;

    await db.execute({
      sql: `UPDATE drills
            SET attempts = ?, solved_count = ?, streak = ?, next_review_at = ?, last_practiced_at = ?
            WHERE id = ?`,
      args: [attempts, solvedCount, streak, nextReviewAt, now, Number(id)],
    });

    return NextResponse.json({
      ok: true,
      id: Number(id),
      attempts,
      solvedCount,
      streak,
      nextReviewAt,
      intervalDays,
    });
  } catch (err) {
    console.error('POST /api/drills/[id]/attempt error:', err);
    return NextResponse.json({ error: 'Error registrando intento' }, { status: 500 });
  }
}

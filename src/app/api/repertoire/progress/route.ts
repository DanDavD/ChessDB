import { NextRequest, NextResponse } from 'next/server';
import { ensureSchema } from '@/lib/db';

const SRS_DAYS = [1, 3, 7, 14, 30];

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const lessonId = String(body.lessonId || '').trim();
    const username = String(body.username || 'default').trim().toLowerCase() || 'default';
    const accuracy = Math.max(0, Math.min(100, Number(body.accuracy ?? 100)));

    if (!lessonId) {
      return NextResponse.json({ error: 'lessonId requerido' }, { status: 400 });
    }

    const db = await ensureSchema();
    const now = Math.floor(Date.now() / 1000);

    const existingRes = await db.execute({
      sql: 'SELECT completed_count, best_accuracy, streak FROM lesson_progress WHERE lesson_id = ? AND username = ?',
      args: [lessonId, username],
    });

    const prevCompleted = Number(existingRes.rows[0]?.completed_count ?? 0);
    const prevBest = Number(existingRes.rows[0]?.best_accuracy ?? 0);
    const prevStreak = Number(existingRes.rows[0]?.streak ?? 0);

    const passed = accuracy >= 70;
    const completedCount = prevCompleted + 1;
    const bestAccuracy = Math.max(prevBest, accuracy);
    const streak = passed ? prevStreak + 1 : 0;
    const intervalDays = passed ? SRS_DAYS[Math.min(streak - 1, SRS_DAYS.length - 1)] : 0;
    const nextReviewAt = passed ? now + intervalDays * 86400 : now;

    await db.execute({
      sql: `INSERT INTO lesson_progress (lesson_id, username, completed_count, best_accuracy, streak, next_review_at, last_practiced_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(lesson_id, username) DO UPDATE SET
              completed_count = excluded.completed_count,
              best_accuracy = excluded.best_accuracy,
              streak = excluded.streak,
              next_review_at = excluded.next_review_at,
              last_practiced_at = excluded.last_practiced_at`,
      args: [lessonId, username, completedCount, bestAccuracy, streak, nextReviewAt, now],
    });

    return NextResponse.json({
      ok: true,
      lessonId,
      completedCount,
      bestAccuracy,
      streak,
      nextReviewAt,
      intervalDays,
    });
  } catch (err) {
    console.error('POST /api/repertoire/progress error:', err);
    return NextResponse.json({ error: 'Error guardando progreso' }, { status: 500 });
  }
}

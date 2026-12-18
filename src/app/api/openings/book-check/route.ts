import { NextRequest, NextResponse } from 'next/server';
import { ensureSchema } from '@/lib/db';
import { ensureOpeningsSeeded } from '@/lib/openings-seed';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const epds: string[] = Array.isArray(body.epds) ? body.epds.slice(0, 40) : [];
    if (epds.length === 0) {
      return NextResponse.json({ bookEpds: [] });
    }

    const db = await ensureSchema();
    await ensureOpeningsSeeded();

    const placeholders = epds.map(() => '?').join(',');
    const res = await db.execute({
      sql: `SELECT DISTINCT epd FROM openings WHERE epd IN (${placeholders})`,
      args: epds,
    });

    return NextResponse.json({
      bookEpds: res.rows.map((r) => String(r.epd)),
    });
  } catch (err) {
    console.error('POST /api/openings/book-check error:', err);
    return NextResponse.json({ bookEpds: [] });
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { ensureSchema } from '@/lib/db';
import {
  insertCoachChatMessage,
  parseDemosJson,
  sanitizeVerifiedDemos,
  validateFen,
  type PersistedChatTurn,
  type VerifiedCoachDemo,
} from '@/lib/coach-chat';

const MAX_THREAD_KEY_LENGTH = 256;
const HISTORY_LIMIT = 60;

export interface CoachHistoryGetResponse {
  threadKey: string;
  turns: PersistedChatTurn[];
}

export interface CoachHistoryPostBody {
  threadKey: string;
  role: 'user' | 'assistant';
  content: string;
  username?: string;
  demos?: VerifiedCoachDemo[];
  fenSnapshot?: string | null;
  whatIfLine?: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export async function GET(req: NextRequest) {
  try {
    const rawThreadKey = req.nextUrl.searchParams.get('threadKey');
    const threadKey = rawThreadKey?.trim() ?? '';

    if (!threadKey) {
      return NextResponse.json(
        { error: 'Missing required query parameter: threadKey' },
        { status: 400 }
      );
    }

    if (threadKey.length > MAX_THREAD_KEY_LENGTH) {
      return NextResponse.json(
        { error: 'Invalid threadKey: exceeds maximum length' },
        { status: 400 }
      );
    }

    const db = await ensureSchema();
    const res = await db.execute({
      sql: `SELECT id, role, content, demos_json, fen_snapshot, what_if_line, created_at
            FROM (
              SELECT id, role, content, demos_json, fen_snapshot, what_if_line, created_at
              FROM coach_chat_messages
              WHERE thread_key = ?
              ORDER BY id DESC
              LIMIT ?
            )
            ORDER BY id ASC`,
      args: [threadKey, HISTORY_LIMIT],
    });

    const turns: PersistedChatTurn[] = res.rows.map((row) => {
      const rawRole = String(row.role);
      const role: 'user' | 'assistant' =
        rawRole === 'assistant' ? 'assistant' : 'user';
      const rawFen =
        row.fen_snapshot !== null && row.fen_snapshot !== undefined
          ? String(row.fen_snapshot)
          : null;
      const rawWhatIf =
        row.what_if_line !== null && row.what_if_line !== undefined
          ? String(row.what_if_line)
          : null;

      return {
        id: Number(row.id),
        role,
        content: String(row.content ?? ''),
        demos: parseDemosJson(row.demos_json),
        fenSnapshot: rawFen ? validateFen(rawFen) : null,
        whatIfLine: rawWhatIf && rawWhatIf.trim() ? rawWhatIf : null,
        createdAt: Number(row.created_at),
      };
    });

    const payload: CoachHistoryGetResponse = {
      threadKey,
      turns,
    };

    return NextResponse.json(payload);
  } catch (err) {
    console.error('GET /api/coach/history error:', err);
    return NextResponse.json(
      { error: 'Failed to load coach chat history' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json(
        { error: 'Invalid JSON request body' },
        { status: 400 }
      );
    }

    if (!isRecord(rawBody)) {
      return NextResponse.json(
        { error: 'Request body must be a JSON object' },
        { status: 400 }
      );
    }

    const threadKey =
      typeof rawBody.threadKey === 'string' ? rawBody.threadKey.trim() : '';
    if (!threadKey) {
      return NextResponse.json(
        { error: 'Missing required field: threadKey' },
        { status: 400 }
      );
    }
    if (threadKey.length > MAX_THREAD_KEY_LENGTH) {
      return NextResponse.json(
        { error: 'Invalid threadKey: exceeds maximum length' },
        { status: 400 }
      );
    }

    const role = rawBody.role;
    if (role !== 'user' && role !== 'assistant') {
      return NextResponse.json(
        { error: 'Invalid field: role must be "user" or "assistant"' },
        { status: 400 }
      );
    }

    const content =
      typeof rawBody.content === 'string' ? rawBody.content.trim() : '';
    if (!content) {
      return NextResponse.json(
        { error: 'Missing required field: content' },
        { status: 400 }
      );
    }

    let username = 'default';
    if (rawBody.username !== undefined && rawBody.username !== null) {
      if (typeof rawBody.username !== 'string') {
        return NextResponse.json(
          { error: 'Invalid field: username must be a string' },
          { status: 400 }
        );
      }
      username = rawBody.username.trim().toLowerCase() || 'default';
    }

    let demos: VerifiedCoachDemo[] = [];
    if (rawBody.demos !== undefined && rawBody.demos !== null) {
      if (!Array.isArray(rawBody.demos)) {
        return NextResponse.json(
          { error: 'Invalid field: demos must be an array' },
          { status: 400 }
        );
      }
      demos = sanitizeVerifiedDemos(rawBody.demos);
    }

    let fenSnapshot: string | null = null;
    if (rawBody.fenSnapshot !== undefined && rawBody.fenSnapshot !== null) {
      if (typeof rawBody.fenSnapshot !== 'string') {
        return NextResponse.json(
          { error: 'Invalid field: fenSnapshot must be a string' },
          { status: 400 }
        );
      }
      const trimmedFen = rawBody.fenSnapshot.trim();
      if (trimmedFen) {
        const verified = validateFen(trimmedFen);
        if (!verified) {
          return NextResponse.json(
            { error: 'Invalid field: fenSnapshot is not a legal FEN string' },
            { status: 400 }
          );
        }
        fenSnapshot = verified;
      }
    }

    let whatIfLine: string | null = null;
    if (rawBody.whatIfLine !== undefined && rawBody.whatIfLine !== null) {
      if (typeof rawBody.whatIfLine !== 'string') {
        return NextResponse.json(
          { error: 'Invalid field: whatIfLine must be a string' },
          { status: 400 }
        );
      }
      const trimmedLine = rawBody.whatIfLine.trim();
      whatIfLine = trimmedLine || null;
    }

    const id = await insertCoachChatMessage({
      threadKey,
      username,
      role,
      content,
      demos,
      fenSnapshot,
      whatIfLine,
    });

    return NextResponse.json({ ok: true, id });
  } catch (err) {
    console.error('POST /api/coach/history error:', err);
    return NextResponse.json(
      { error: 'Failed to save coach chat message' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const rawThreadKey = req.nextUrl.searchParams.get('threadKey');
    const threadKey = rawThreadKey?.trim() ?? '';

    if (!threadKey) {
      return NextResponse.json(
        { error: 'Missing required query parameter: threadKey' },
        { status: 400 }
      );
    }

    const db = await ensureSchema();
    await db.execute({
      sql: 'DELETE FROM coach_chat_messages WHERE thread_key = ?',
      args: [threadKey],
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/coach/history error:', err);
    return NextResponse.json(
      { error: 'Failed to clear coach chat history' },
      { status: 500 }
    );
  }
}

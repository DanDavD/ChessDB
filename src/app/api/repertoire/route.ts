import { NextRequest, NextResponse } from 'next/server';
import { Chess } from 'chess.js';
import { ensureSchema } from '@/lib/db';

interface OpponentPatternBucket {
  key: string;
  label: string;
  description: string;
  system: 'KIA' | 'KID';
  userColor: 'white' | 'black';
  games: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  samplePgn: string;
  sampleFen: string;
  sampleGameId: string;
  recommendedPlan: string;
}

function detectOpponentSetup(
  pgn: string,
  userColor: 'white' | 'black'
): { key: string; label: string; description: string; recommendedPlan: string; branchPly: number } | null {
  try {
    const chess = new Chess();
    chess.loadPgn(pgn);
    const hist = chess.history({ verbose: true }).slice(0, 14);
    if (hist.length < 4) return null;

    const oppMoves = hist
      .filter((m) => (userColor === 'white' ? m.color === 'b' : m.color === 'w'))
      .map((m) => m.san.replace(/[+#]/g, ''));
    const oppSet = new Set(oppMoves);

    if (userColor === 'black') {
      // Opponent is White playing against KID / Pirc
      if (oppSet.has('f4')) {
        return {
          key: 'white_austrian_f4',
          label: 'Ataque Austríaco (f4)',
          description: 'Blancas lanzan e4 + d4 + f4 para aplastar el centro.',
          recommendedPlan: 'Enroca rápido (...O-O) y golpea el centro con ...c5! o ...Na6 + ...c5 antes de que avance e5.',
          branchPly: Math.min(hist.length, 8),
        };
      }
      if (oppSet.has('Be3') && (oppSet.has('Qd2') || oppSet.has('f3'))) {
        return {
          key: 'white_150_attack',
          label: 'Ataque 150 / Sämisch (Be3 + Qd2 / f3)',
          description: 'Blancas preparan Bh6 para cambiar tu alfil de g7 y enrocar largo (O-O-O).',
          recommendedPlan: 'No cambies tu alfil gratis: contraataque rápido en el flanco de dama con ...c6, ...b5, ...Qa5 o ruptura ...e5.',
          branchPly: Math.min(hist.length, 10),
        };
      }
      if (oppSet.has('Bc4')) {
        return {
          key: 'white_bc4',
          label: 'Alfil agresivo en c4 (Bc4)',
          description: 'Blancas apuntan directo a f7 desde temprano.',
          recommendedPlan: 'Completa ...Bg7 y ...O-O, luego golpea al alfil con ...c6 + ...d5 o ...Nxe4 / ...Nc6-a5.',
          branchPly: Math.min(hist.length, 8),
        };
      }
      if (oppSet.has('Bg5')) {
        return {
          key: 'white_bg5',
          label: 'Clavada temprana (Bg5)',
          description: 'Blancas clavan tu caballo de f6 para frenar ...e5.',
          recommendedPlan: 'Mantén calma con ...h6 (si Bh4, ...g5 o ...c5) y busca romper el centro con ...c5 o ...Nbd7 + ...e5.',
          branchPly: Math.min(hist.length, 8),
        };
      }
      if (oppSet.has('d4') && oppSet.has('c4')) {
        return {
          key: 'white_classical_kid',
          label: 'Centro Clásico KID (d4 + c4)',
          description: 'Estructura clásica de Defensa India de Rey.',
          recommendedPlan: 'Juega ...O-O, ...d6, ...e5 (o ...c5). Si cierra con d5, retira Nf6 a e8/h5 y lanza la tormenta ...f5-f4!',
          branchPly: Math.min(hist.length, 10),
        };
      }
      if (oppSet.has('e4') && oppSet.has('d4')) {
        return {
          key: 'white_pirc_classical',
          label: 'Centro Clásico Pirc (e4 + d4)',
          description: 'Blancas toman el centro clásico contra tu Pirc.',
          recommendedPlan: 'Usa ...Bg4 para clavar el caballo de f3, desarrolla ...Nbd7 y golpea el centro con ...e5 o ...c5.',
          branchPly: Math.min(hist.length, 10),
        };
      }
      return {
        key: 'white_other_vs_kid',
        label: `Sistema lateral (${oppMoves.slice(0, 3).join(', ')})`,
        description: 'Blancas juegan un esquema menos común contra tu fianchetto.',
        recommendedPlan: 'Completa tu triángulo ...Nf6, ...g6, ...Bg7, ...O-O y toma el centro con ...e5 o ...c5.',
        branchPly: Math.min(hist.length, 8),
      };
    } else {
      // Opponent is Black playing against KIA / Réti
      if (oppSet.has('d5') && oppSet.has('c5')) {
        return {
          key: 'black_d5_c5',
          label: 'Centro Fuerte (...d5 + ...c5)',
          description: 'Negras toman espacio central rápido contra tu KIA/Réti.',
          recommendedPlan: 'Enroca (O-O), sostén con d3 + Nbd2 y rompe con e4 o c4 para activar tu alfil de g2 en la diagonal larga.',
          branchPly: Math.min(hist.length, 8),
        };
      }
      if (oppSet.has('e6') && oppSet.has('d5')) {
        return {
          key: 'black_french_setup',
          label: 'Estructura Francesa (...e6 + ...d5)',
          description: 'El escenario SOÑADO para el ataque de Fischer en KIA.',
          recommendedPlan: 'Juega d3, Nbd2, e4, Re1, e5! Luego maniobra Nf1-h2-g4 + h4-h5 + Bf4 directo al rey negro.',
          branchPly: Math.min(hist.length, 10),
        };
      }
      if (oppSet.has('e5')) {
        return {
          key: 'black_e5',
          label: 'Respuesta Abierta (...e5)',
          description: 'Negras ocupan e5 (tipo Siciliana/Inglesa invertida).',
          recommendedPlan: 'Completa g3 + Bg2 + O-O, juega d3 + c4 o e4 según su desarrollo, y presiona el punto d5.',
          branchPly: Math.min(hist.length, 8),
        };
      }
      if (oppSet.has('Bg4') || oppSet.has('Bf5')) {
        return {
          key: 'black_active_bishop',
          label: 'Alfil fuera de cadena (...Bf5 / ...Bg4)',
          description: 'Negras sacan su alfil de casillas claras rápido.',
          recommendedPlan: 'Juega h3 + d3 + Nbd2 + e4 para ganar tiempos sobre el alfil y controlar el centro.',
          branchPly: Math.min(hist.length, 8),
        };
      }
      return {
        key: 'black_solid_d5',
        label: `Setup Sólido (${oppMoves.slice(0, 3).join(', ')})`,
        description: 'Negras desarrollan piezas sólidamente contra tu KIA.',
        recommendedPlan: 'Completa Nf3, g3, Bg2, O-O, d3, Nbd2, e4 y decide entre Re1+e5 (ataque flanco rey) o c4.',
        branchPly: Math.min(hist.length, 8),
      };
    }
  } catch {
    return null;
  }
}

function slicePgnToPly(pgn: string, plyCount: number): { pgn: string; fen: string } {
  const chess = new Chess();
  chess.loadPgn(pgn);
  const hist = chess.history().slice(0, plyCount);
  const replay = new Chess();
  for (const san of hist) {
    replay.move(san);
  }
  const formatted = hist
    .map((s, i) => (i % 2 === 0 ? `${Math.floor(i / 2) + 1}. ${s}` : s))
    .join(' ');
  return { pgn: formatted, fen: replay.fen() };
}

export async function GET(req: NextRequest) {
  try {
    const db = await ensureSchema();
    const sp = req.nextUrl.searchParams;
    let username = sp.get('username')?.trim().toLowerCase() || '';

    if (!username) {
      const pRes = await db.execute(
        'SELECT username FROM players ORDER BY last_synced_at DESC LIMIT 1'
      );
      username = pRes.rows[0]?.username ? String(pRes.rows[0].username) : 'default';
    }

    // 1. Custom saved repertoire lines
    const linesRes = await db.execute({
      sql: `SELECT id, username, title, system, color, category, pgn, notes, created_at
            FROM repertoire_lines
            WHERE username = ? OR username = 'default'
            ORDER BY created_at DESC`,
      args: [username],
    });
    const customLines = linesRes.rows.map((r) => ({
      id: Number(r.id),
      username: String(r.username),
      title: String(r.title),
      system: String(r.system),
      color: String(r.color) as 'white' | 'black',
      category: String(r.category),
      pgn: String(r.pgn),
      notes: String(r.notes),
      createdAt: Number(r.created_at),
    }));

    // 2. Lesson progress
    const progRes = await db.execute({
      sql: `SELECT lesson_id, completed_count, best_accuracy, streak, next_review_at, last_practiced_at
            FROM lesson_progress
            WHERE username = ?`,
      args: [username],
    });
    const progress: Record<
      string,
      {
        completedCount: number;
        bestAccuracy: number;
        streak: number;
        nextReviewAt: number;
        lastPracticedAt: number | null;
      }
    > = {};
    for (const r of progRes.rows) {
      progress[String(r.lesson_id)] = {
        completedCount: Number(r.completed_count),
        bestAccuracy: Number(r.best_accuracy),
        streak: Number(r.streak),
        nextReviewAt: Number(r.next_review_at),
        lastPracticedAt: r.last_practiced_at !== null ? Number(r.last_practiced_at) : null,
      };
    }

    // 3. Opponent Scout: analyze ALL synced games to find what opponents actually play against user's KIA & KID!
    const gamesRes = await db.execute({
      sql: `SELECT id, pgn, user_color, result, structure_tag
            FROM games
            WHERE username = ?
            ORDER BY end_time DESC
            LIMIT 200`,
      args: [username],
    });

    const buckets = new Map<string, OpponentPatternBucket>();

    for (const row of gamesRes.rows) {
      const userColor = String(row.user_color) as 'white' | 'black';
      const structureTag = String(row.structure_tag);
      const isKIA = userColor === 'white' && structureTag.includes('KIA');
      const isKID =
        userColor === 'black' &&
        (structureTag.includes('KID') || structureTag.includes('Pirc'));

      if (!isKIA && !isKID) continue;

      const pgn = String(row.pgn);
      const detected = detectOpponentSetup(pgn, userColor);
      if (!detected) continue;

      const existing = buckets.get(detected.key);
      const res = String(row.result);
      if (existing) {
        existing.games += 1;
        if (res === 'win') existing.wins += 1;
        else if (res === 'loss') existing.losses += 1;
        else existing.draws += 1;
        existing.winRate = Math.round((existing.wins / existing.games) * 100);
      } else {
        const sliced = slicePgnToPly(pgn, detected.branchPly);
        buckets.set(detected.key, {
          key: detected.key,
          label: detected.label,
          description: detected.description,
          system: isKIA ? 'KIA' : 'KID',
          userColor,
          games: 1,
          wins: res === 'win' ? 1 : 0,
          losses: res === 'loss' ? 1 : 0,
          draws: res === 'draw' ? 1 : 0,
          winRate: res === 'win' ? 100 : 0,
          samplePgn: sliced.pgn,
          sampleFen: sliced.fen,
          sampleGameId: String(row.id),
          recommendedPlan: detected.recommendedPlan,
        });
      }
    }

    const opponentScout = Array.from(buckets.values()).sort((a, b) => b.games - a.games);

    return NextResponse.json({
      activeUsername: username,
      customLines,
      progress,
      opponentScout,
    });
  } catch (err) {
    console.error('GET /api/repertoire error:', err);
    return NextResponse.json({ error: 'Error cargando repertorio' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const username = String(body.username || 'default').trim().toLowerCase() || 'default';
    const title = String(body.title || '').trim();
    const system = String(body.system || 'KID').trim();
    const color = body.color === 'white' ? 'white' : 'black';
    const pgn = String(body.pgn || '').trim();
    const notes = String(body.notes || '').trim();

    if (!title || !pgn) {
      return NextResponse.json({ error: 'Título y jugadas (PGN) son obligatorios.' }, { status: 400 });
    }

    // Validate PGN legality
    try {
      const c = new Chess();
      c.loadPgn(pgn);
      if (c.history().length === 0) {
        return NextResponse.json({ error: 'La línea debe tener al menos una jugada legal.' }, { status: 400 });
      }
    } catch {
      return NextResponse.json({ error: 'El PGN ingresado no es válido.' }, { status: 400 });
    }

    const db = await ensureSchema();
    const now = Math.floor(Date.now() / 1000);
    const res = await db.execute({
      sql: `INSERT INTO repertoire_lines (username, title, system, color, category, pgn, notes, created_at)
            VALUES (?, ?, ?, ?, 'custom', ?, ?, ?)`,
      args: [username, title, system, color, pgn, notes, now],
    });

    return NextResponse.json({
      ok: true,
      id: Number(res.lastInsertRowid),
    });
  } catch (err) {
    console.error('POST /api/repertoire error:', err);
    return NextResponse.json({ error: 'Error guardando línea de repertorio' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const id = Number(req.nextUrl.searchParams.get('id'));
    if (!id) {
      return NextResponse.json({ error: 'ID inválido' }, { status: 400 });
    }
    const db = await ensureSchema();
    await db.execute({ sql: 'DELETE FROM repertoire_lines WHERE id = ?', args: [id] });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/repertoire error:', err);
    return NextResponse.json({ error: 'Error eliminando línea' }, { status: 500 });
  }
}

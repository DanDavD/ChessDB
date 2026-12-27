import { Chess } from 'chess.js';
import { ensureSchema } from './db';

export interface CoachMemoryItem {
  topicKey: string;
  topicLabel: string;
  system: string;
  category: 'opening_setup' | 'nemesis_move' | 'phase' | 'tactic' | 'sim_drill';
  weaknessScore: number; // 0-100 (higher = needs more training!)
  masteryScore: number;  // 0-100 (higher = mastered!)
  occurrences: number;
  mistakesCount: number;
  successesCount: number;
  lastNote: string;
  updatedAt: number;
}

/**
 * Recomputes and refreshes the player's adaptive Coach Memory directly from:
 * - All synced Chess.com games (winrates by opponent setup in KID/KIA)
 * - Stockfish analyzed moves (blunders by phase, move-number transition 6-14, nemesis moves)
 * - Practice history (drills solved/missed, opening simulator runs)
 * Preserves learned practice adjustments so the Coach genuinely remembers progress over time.
 */
export async function rebuildAndGetCoachMemory(username: string): Promise<{
  weaknesses: CoachMemoryItem[];
  strengths: CoachMemoryItem[];
  summaryText: string;
  totalGamesAnalyzed: number;
  totalGames: number;
}> {
  const db = await ensureSchema();
  const user = username.trim().toLowerCase();
  const now = Math.floor(Date.now() / 1000);

  const gamesRes = await db.execute({
    sql: `SELECT id, pgn, user_color, result, structure_tag, opening_family,
                 sf_accuracy, blunders_count, analyzed_at
          FROM games WHERE username = ? ORDER BY end_time DESC LIMIT 150`,
    args: [user],
  });

  const games = gamesRes.rows;
  const totalGames = games.length;
  const totalGamesAnalyzed = games.filter((g) => g.analyzed_at !== null).length;

  // 1. Detect opponent setup performance across all KID/KIA games
  const setupStats = new Map<
    string,
    { label: string; system: string; games: number; wins: number; losses: number }
  >();

  for (const g of games) {
    const color = String(g.user_color);
    const struct = String(g.structure_tag);
    const isKia = color === 'white' && struct.includes('KIA');
    const isKid = color === 'black' && (struct.includes('KID') || struct.includes('Pirc'));
    if (!isKia && !isKid) continue;

    try {
      const c = new Chess();
      c.loadPgn(String(g.pgn));
      const hist = c.history({ verbose: true }).slice(0, 14);
      const oppSans = new Set(
        hist
          .filter((m) => (color === 'white' ? m.color === 'b' : m.color === 'w'))
          .map((m) => m.san.replace(/[+#]/g, ''))
      );

      let key = '';
      let label = '';
      if (isKid) {
        if (oppSans.has('f4')) {
          key = 'setup_kid_austrian_f4';
          label = 'Contra Ataque Austríaco (f4)';
        } else if (oppSans.has('Bg5')) {
          key = 'setup_kid_bg5';
          label = 'Contra Clavada temprana (Bg5)';
        } else if (oppSans.has('Be3') && (oppSans.has('Qd2') || oppSans.has('f3'))) {
          key = 'setup_kid_150';
          label = 'Contra Ataque 150 / Sämisch (Be3+Qd2)';
        } else if (oppSans.has('Qh5') || oppSans.has('Qf3')) {
          key = 'setup_kid_early_queen';
          label = 'Contra Dama Temprana (Qh5/Qf3)';
        } else if (oppSans.has('Bc4')) {
          key = 'setup_kid_bc4';
          label = 'Contra Alfil agresivo (Bc4)';
        } else if (oppSans.has('d4') && oppSans.has('c4')) {
          key = 'setup_kid_classical';
          label = 'KID Clásica (d4 + c4)';
        } else if (oppSans.has('e4') && oppSans.has('d4')) {
          key = 'setup_pirc_classical';
          label = 'Pirc Centro Clásico (e4 + d4)';
        } else {
          key = 'setup_kid_weird';
          label = 'Aperturas raras vs KID/Pirc';
        }
      } else {
        if (oppSans.has('d5') && oppSans.has('c5')) {
          key = 'setup_kia_d5_c5';
          label = 'KIA vs Centro Fuerte (...d5 + ...c5)';
        } else if (oppSans.has('e6') && oppSans.has('d5')) {
          key = 'setup_kia_french';
          label = 'KIA vs Francesa (...e6 + ...d5)';
        } else if (oppSans.has('e5')) {
          key = 'setup_kia_e5';
          label = 'KIA vs Respuesta Abierta (...e5)';
        } else if (oppSans.has('Bf5') || oppSans.has('Bg4')) {
          key = 'setup_kia_bishop_out';
          label = 'KIA vs Alfil activo (...Bf5 / ...Bg4)';
        } else {
          key = 'setup_kia_weird';
          label = 'KIA vs Esquemas raros';
        }
      }

      const entry = setupStats.get(key) || {
        label,
        system: isKia ? 'KIA' : 'KID',
        games: 0,
        wins: 0,
        losses: 0,
      };
      entry.games += 1;
      if (g.result === 'win') entry.wins += 1;
      else if (g.result === 'loss') entry.losses += 1;
      setupStats.set(key, entry);
    } catch {
      // ignore malformed PGN
    }
  }

  // 2. Analyze transition mistakes (moves 6-14 = Opening -> Middlegame!) & impulsive clock blunders
  const transitionRes = await db.execute({
    sql: `SELECT
            SUM(CASE WHEN m.move_number BETWEEN 6 AND 14 AND m.classification IN ('blunder','mistake') THEN 1 ELSE 0 END) AS trans_errors,
            SUM(CASE WHEN m.move_number BETWEEN 6 AND 14 THEN 1 ELSE 0 END) AS trans_moves,
            SUM(CASE WHEN m.move_number <= 5 AND m.classification IN ('blunder','mistake') THEN 1 ELSE 0 END) AS early_errors,
            SUM(CASE WHEN m.phase = 'endgame' AND m.classification IN ('blunder','mistake') THEN 1 ELSE 0 END) AS endgame_errors,
            SUM(CASE WHEN m.phase = 'endgame' THEN 1 ELSE 0 END) AS endgame_moves
          FROM game_moves m
          JOIN games g ON g.id = m.game_id
          WHERE g.username = ? AND m.is_user_move = 1`,
    args: [user],
  });

  const tRow = transitionRes.rows[0];
  const transErrors = Number(tRow?.trans_errors ?? 0);
  const transMoves = Number(tRow?.trans_moves ?? 0);
  const endgameErrors = Number(tRow?.endgame_errors ?? 0);
  const endgameMoves = Number(tRow?.endgame_moves ?? 0);

  // Upsert derived memory topics (blending with any existing practice successes/mistakes)
  const existingMemRes = await db.execute({
    sql: 'SELECT topic_key, mistakes_count, successes_count FROM coach_memory WHERE username = ?',
    args: [user],
  });
  const existingMap = new Map<string, { mistakes: number; successes: number }>();
  for (const r of existingMemRes.rows) {
    existingMap.set(String(r.topic_key), {
      mistakes: Number(r.mistakes_count),
      successes: Number(r.successes_count),
    });
  }

  const batch: { sql: string; args: (string | number)[] }[] = [];

  for (const [key, st] of setupStats.entries()) {
    if (st.games < 1) continue;
    const winRate = Math.round((st.wins / st.games) * 100);
    const prev = existingMap.get(key) || { mistakes: 0, successes: 0 };
    // Combine game winrate with practice record: low winrate + high games = high weakness!
    const practiceAdj = Math.min(25, prev.mistakes * 5) - Math.min(30, prev.successes * 6);
    const sampleWeight = Math.min(1, st.games / 4);
    const rawWeakness = (100 - winRate) * (0.65 + 0.35 * sampleWeight) + practiceAdj;
    const weaknessScore = Math.max(5, Math.min(98, Math.round(rawWeakness)));
    const masteryScore = Math.max(5, Math.min(98, 100 - weaknessScore));
    const note = `${st.games} partidas (${winRate}% WR: ${st.wins}W-${st.losses}L)`;

    batch.push({
      sql: `INSERT INTO coach_memory (
              username, topic_key, topic_label, system, category,
              weakness_score, mastery_score, occurrences, mistakes_count, successes_count,
              last_note, updated_at
            ) VALUES (?, ?, ?, ?, 'opening_setup', ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(username, topic_key) DO UPDATE SET
              topic_label = excluded.topic_label,
              weakness_score = excluded.weakness_score,
              mastery_score = excluded.mastery_score,
              occurrences = excluded.occurrences,
              last_note = excluded.last_note,
              updated_at = excluded.updated_at`,
      args: [
        user,
        key,
        st.label,
        st.system,
        weaknessScore,
        masteryScore,
        st.games,
        prev.mistakes,
        prev.successes,
        note,
        now,
      ],
    });
  }

  if (transMoves >= 8) {
    const errRate = (transErrors / transMoves) * 100;
    const weakness = Math.max(15, Math.min(95, Math.round(errRate * 3.5)));
    batch.push({
      sql: `INSERT INTO coach_memory (
              username, topic_key, topic_label, system, category,
              weakness_score, mastery_score, occurrences, mistakes_count, successes_count,
              last_note, updated_at
            ) VALUES (?, 'phase_transition_6_14', 'Transición Apertura → Medio Juego (jugadas 6–14)', 'BOTH', 'phase', ?, ?, ?, ?, 0, ?, ?)
            ON CONFLICT(username, topic_key) DO UPDATE SET
              weakness_score = excluded.weakness_score,
              mastery_score = excluded.mastery_score,
              occurrences = excluded.occurrences,
              last_note = excluded.last_note,
              updated_at = excluded.updated_at`,
      args: [
        user,
        weakness,
        100 - weakness,
        transMoves,
        transErrors,
        `${transErrors} errores graves en ${transMoves} jugadas de transición`,
        now,
      ],
    });
  }

  if (endgameMoves >= 8) {
    const errRate = (endgameErrors / endgameMoves) * 100;
    const weakness = Math.max(15, Math.min(95, Math.round(errRate * 3.5)));
    batch.push({
      sql: `INSERT INTO coach_memory (
              username, topic_key, topic_label, system, category,
              weakness_score, mastery_score, occurrences, mistakes_count, successes_count,
              last_note, updated_at
            ) VALUES (?, 'phase_endgame', 'Finales tras KID / KIA', 'BOTH', 'phase', ?, ?, ?, ?, 0, ?, ?)
            ON CONFLICT(username, topic_key) DO UPDATE SET
              weakness_score = excluded.weakness_score,
              mastery_score = excluded.mastery_score,
              occurrences = excluded.occurrences,
              last_note = excluded.last_note,
              updated_at = excluded.updated_at`,
      args: [
        user,
        weakness,
        100 - weakness,
        endgameMoves,
        endgameErrors,
        `${endgameErrors} errores graves en ${endgameMoves} jugadas de final`,
        now,
      ],
    });
  }

  if (batch.length > 0) {
    await db.batch(batch, 'write');
  }

  const allRes = await db.execute({
    sql: `SELECT * FROM coach_memory WHERE username = ? ORDER BY weakness_score DESC`,
    args: [user],
  });

  const all: CoachMemoryItem[] = allRes.rows.map((r) => ({
    topicKey: String(r.topic_key),
    topicLabel: String(r.topic_label),
    system: String(r.system),
    category: String(r.category) as CoachMemoryItem['category'],
    weaknessScore: Number(r.weakness_score),
    masteryScore: Number(r.mastery_score),
    occurrences: Number(r.occurrences),
    mistakesCount: Number(r.mistakes_count),
    successesCount: Number(r.successes_count),
    lastNote: String(r.last_note),
    updatedAt: Number(r.updated_at),
  }));

  const weaknesses = all.filter((x) => x.weaknessScore >= 45).slice(0, 6);
  const strengths = [...all]
    .sort((a, b) => b.masteryScore - a.masteryScore)
    .filter((x) => x.masteryScore >= 58)
    .slice(0, 4);

  const summaryText =
    weaknesses.length > 0
      ? `Debilidades recordadas de @${user}: ${weaknesses
          .slice(0, 3)
          .map((w) => `${w.topicLabel} (riesgo ${w.weaknessScore}%, ${w.lastNote})`)
          .join(' | ')}. Fortalezas: ${
          strengths
            .slice(0, 2)
            .map((s) => `${s.topicLabel} (${s.lastNote})`)
            .join(' | ') || 'en construcción'
        }.`
      : `Aún recopilando memoria de @${user}.`;

  return { weaknesses, strengths, summaryText, totalGamesAnalyzed, totalGames };
}

/**
 * Records a live practice event (mistake or mastery) so the Coach Memory adapts immediately!
 */
export async function recordCoachMemoryEvent(params: {
  username: string;
  topicKey: string;
  topicLabel: string;
  system: string;
  category?: CoachMemoryItem['category'];
  success: boolean;
  note?: string;
}) {
  const db = await ensureSchema();
  const user = params.username.trim().toLowerCase() || 'default';
  const now = Math.floor(Date.now() / 1000);

  const existing = await db.execute({
    sql: `SELECT weakness_score, mastery_score, occurrences, mistakes_count, successes_count
          FROM coach_memory WHERE username = ? AND topic_key = ?`,
    args: [user, params.topicKey],
  });

  const prevWeak = existing.rows[0] ? Number(existing.rows[0].weakness_score) : 55;
  const prevOcc = existing.rows[0] ? Number(existing.rows[0].occurrences) : 0;
  const prevMis = existing.rows[0] ? Number(existing.rows[0].mistakes_count) : 0;
  const prevSuc = existing.rows[0] ? Number(existing.rows[0].successes_count) : 0;

  const nextWeak = params.success
    ? Math.max(10, Math.round(prevWeak - 7))
    : Math.min(98, Math.round(prevWeak + 10));
  const nextMastery = 100 - nextWeak;

  await db.execute({
    sql: `INSERT INTO coach_memory (
            username, topic_key, topic_label, system, category,
            weakness_score, mastery_score, occurrences, mistakes_count, successes_count,
            last_note, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(username, topic_key) DO UPDATE SET
            weakness_score = excluded.weakness_score,
            mastery_score = excluded.mastery_score,
            occurrences = excluded.occurrences,
            mistakes_count = excluded.mistakes_count,
            successes_count = excluded.successes_count,
            last_note = COALESCE(NULLIF(excluded.last_note, ''), coach_memory.last_note),
            updated_at = excluded.updated_at`,
    args: [
      user,
      params.topicKey,
      params.topicLabel,
      params.system,
      params.category || 'sim_drill',
      nextWeak,
      nextMastery,
      prevOcc + 1,
      prevMis + (params.success ? 0 : 1),
      prevSuc + (params.success ? 1 : 0),
      params.note || '',
      now,
    ],
  });
}

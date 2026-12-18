import { NextRequest, NextResponse } from 'next/server';
import { ensureSchema } from '@/lib/db';
import { ensureOpeningsSeeded } from '@/lib/openings-seed';

export async function GET(req: NextRequest) {
  try {
    const db = await ensureSchema();
    const openingsInDb = await ensureOpeningsSeeded();

    const sp = req.nextUrl.searchParams;
    const rawUser = sp.get('username')?.trim().toLowerCase() || '';
    const structureFilter = sp.get('structure') || '';
    const colorFilter = sp.get('color') || '';

    const playersRes = await db.execute(
      'SELECT username, avatar, country, stats_json, last_synced_at FROM players ORDER BY last_synced_at DESC'
    );
    const players = playersRes.rows.map((r) => ({
      username: String(r.username),
      avatar: r.avatar ? String(r.avatar) : null,
      country: r.country ? String(r.country) : null,
      stats: r.stats_json ? JSON.parse(String(r.stats_json)) : null,
      lastSyncedAt: r.last_synced_at ? Number(r.last_synced_at) : null,
    }));

    const username = rawUser || players[0]?.username || '';
    const activePlayer = players.find((p) => p.username === username) || null;

    if (!username) {
      return NextResponse.json({
        activeUsername: '',
        players: [],
        activePlayer: null,
        openingsInDb,
        summary: null,
      });
    }

    const gameConds = ['username = ?'];
    const gameArgs: (string | number)[] = [username];
    if (structureFilter) {
      gameConds.push('structure_tag = ?');
      gameArgs.push(structureFilter);
    }
    if (colorFilter === 'white' || colorFilter === 'black') {
      gameConds.push('user_color = ?');
      gameArgs.push(colorFilter);
    }

    const gamesRes = await db.execute({
      sql: `SELECT id, time_class, end_time, user_color, user_rating, opponent_username,
                   opponent_rating, result, termination, eco, opening_name, opening_family,
                   structure_tag, chesscom_accuracy, sf_accuracy, blunders_count,
                   mistakes_count, inaccuracies_count, moves_count, analyzed_at
            FROM games
            WHERE ${gameConds.join(' AND ')}
            ORDER BY end_time ASC`,
      args: gameArgs,
    });

    const games = gamesRes.rows;
    const totalGames = games.length;
    const analyzedGames = games.filter((g) => g.analyzed_at !== null);
    const wins = games.filter((g) => g.result === 'win').length;
    const losses = games.filter((g) => g.result === 'loss').length;
    const draws = games.filter((g) => g.result === 'draw').length;

    const sfAccValues = analyzedGames
      .map((g) => (g.sf_accuracy !== null ? Number(g.sf_accuracy) : null))
      .filter((v): v is number => v !== null);
    const ccAccValues = games
      .map((g) => (g.chesscom_accuracy !== null ? Number(g.chesscom_accuracy) : null))
      .filter((v): v is number => v !== null);

    const avgSfAccuracy =
      sfAccValues.length > 0
        ? Number((sfAccValues.reduce((a, b) => a + b, 0) / sfAccValues.length).toFixed(1))
        : null;
    const avgChesscomAccuracy =
      ccAccValues.length > 0
        ? Number((ccAccValues.reduce((a, b) => a + b, 0) / ccAccValues.length).toFixed(1))
        : null;

    const totalBlunders = analyzedGames.reduce((sum, g) => sum + Number(g.blunders_count), 0);
    const totalMistakes = analyzedGames.reduce((sum, g) => sum + Number(g.mistakes_count), 0);
    const totalInaccuracies = analyzedGames.reduce(
      (sum, g) => sum + Number(g.inaccuracies_count),
      0
    );

    const whiteGames = games.filter((g) => g.user_color === 'white');
    const blackGames = games.filter((g) => g.user_color === 'black');

    const colorStats = {
      white: {
        games: whiteGames.length,
        wins: whiteGames.filter((g) => g.result === 'win').length,
        losses: whiteGames.filter((g) => g.result === 'loss').length,
        draws: whiteGames.filter((g) => g.result === 'draw').length,
        winRate:
          whiteGames.length > 0
            ? Math.round(
                (whiteGames.filter((g) => g.result === 'win').length / whiteGames.length) * 100
              )
            : 0,
      },
      black: {
        games: blackGames.length,
        wins: blackGames.filter((g) => g.result === 'win').length,
        losses: blackGames.filter((g) => g.result === 'loss').length,
        draws: blackGames.filter((g) => g.result === 'draw').length,
        winRate:
          blackGames.length > 0
            ? Math.round(
                (blackGames.filter((g) => g.result === 'win').length / blackGames.length) * 100
              )
            : 0,
      },
    };

    // Rating trend (latest 60 games)
    const ratingTrend = games.slice(-60).map((g) => ({
      id: String(g.id),
      date: new Date(Number(g.end_time) * 1000).toLocaleDateString('es-ES', {
        month: 'short',
        day: 'numeric',
      }),
      endTime: Number(g.end_time),
      rating: Number(g.user_rating),
      result: String(g.result),
      color: String(g.user_color),
      structureTag: String(g.structure_tag),
      openingFamily: String(g.opening_family),
      accuracy:
        g.sf_accuracy !== null
          ? Number(g.sf_accuracy)
          : g.chesscom_accuracy !== null
            ? Number(g.chesscom_accuracy)
            : null,
    }));

    // Structure Breakdown (highlights KIA Setup & KID/Pirc Setup)
    const structMap = new Map<
      string,
      {
        structureTag: string;
        color: string;
        games: number;
        wins: number;
        losses: number;
        draws: number;
        analyzed: number;
        accSum: number;
        blunders: number;
        mistakes: number;
      }
    >();

    for (const g of games) {
      const tag = String(g.structure_tag);
      const entry = structMap.get(tag) || {
        structureTag: tag,
        color: String(g.user_color),
        games: 0,
        wins: 0,
        losses: 0,
        draws: 0,
        analyzed: 0,
        accSum: 0,
        blunders: 0,
        mistakes: 0,
      };
      entry.games += 1;
      if (g.result === 'win') entry.wins += 1;
      else if (g.result === 'loss') entry.losses += 1;
      else entry.draws += 1;
      if (g.analyzed_at !== null) {
        entry.analyzed += 1;
        entry.accSum += Number(g.sf_accuracy ?? 0);
        entry.blunders += Number(g.blunders_count);
        entry.mistakes += Number(g.mistakes_count);
      }
      structMap.set(tag, entry);
    }

    const structureBreakdown = Array.from(structMap.values())
      .map((s) => ({
        structureTag: s.structureTag,
        color: s.color,
        games: s.games,
        wins: s.wins,
        losses: s.losses,
        draws: s.draws,
        winRate: Math.round((s.wins / s.games) * 100),
        analyzed: s.analyzed,
        avgAccuracy: s.analyzed > 0 ? Number((s.accSum / s.analyzed).toFixed(1)) : null,
        blundersPerGame: s.analyzed > 0 ? Number((s.blunders / s.analyzed).toFixed(2)) : null,
        mistakesPerGame: s.analyzed > 0 ? Number((s.mistakes / s.analyzed).toFixed(2)) : null,
      }))
      .sort((a, b) => b.games - a.games);

    // Opening Breakdown (grouped by family + color)
    const openMap = new Map<
      string,
      {
        openingFamily: string;
        color: string;
        games: number;
        wins: number;
        losses: number;
        draws: number;
        analyzed: number;
        accSum: number;
        blunders: number;
      }
    >();

    for (const g of games) {
      const key = `${g.opening_family}__${g.user_color}`;
      const entry = openMap.get(key) || {
        openingFamily: String(g.opening_family),
        color: String(g.user_color),
        games: 0,
        wins: 0,
        losses: 0,
        draws: 0,
        analyzed: 0,
        accSum: 0,
        blunders: 0,
      };
      entry.games += 1;
      if (g.result === 'win') entry.wins += 1;
      else if (g.result === 'loss') entry.losses += 1;
      else entry.draws += 1;
      if (g.analyzed_at !== null) {
        entry.analyzed += 1;
        entry.accSum += Number(g.sf_accuracy ?? 0);
        entry.blunders += Number(g.blunders_count);
      }
      openMap.set(key, entry);
    }

    const openingBreakdown = Array.from(openMap.values())
      .map((o) => ({
        openingFamily: o.openingFamily,
        color: o.color,
        games: o.games,
        wins: o.wins,
        losses: o.losses,
        draws: o.draws,
        winRate: Math.round((o.wins / o.games) * 100),
        analyzed: o.analyzed,
        avgAccuracy: o.analyzed > 0 ? Number((o.accSum / o.analyzed).toFixed(1)) : null,
        blundersPerGame: o.analyzed > 0 ? Number((o.blunders / o.analyzed).toFixed(2)) : null,
      }))
      .sort((a, b) => b.games - a.games);

    // Move-level analytics for analyzed games
    const moveConds = ['g.username = ?', 'm.is_user_move = 1'];
    const moveArgs: (string | number)[] = [username];
    if (structureFilter) {
      moveConds.push('g.structure_tag = ?');
      moveArgs.push(structureFilter);
    }
    if (colorFilter === 'white' || colorFilter === 'black') {
      moveConds.push('g.user_color = ?');
      moveArgs.push(colorFilter);
    }

    // 1. Nemesis Opponent Moves: opponent_prev_san that triggers your blunders/mistakes
    const nemesisRes = await db.execute({
      sql: `SELECT
              m.opponent_prev_san AS opp_move,
              g.structure_tag AS structure_tag,
              g.user_color AS user_color,
              COUNT(*) AS error_count,
              SUM(CASE WHEN m.classification = 'blunder' THEN 1 ELSE 0 END) AS blunders,
              SUM(CASE WHEN m.classification = 'mistake' THEN 1 ELSE 0 END) AS mistakes,
              ROUND(AVG(m.cp_loss), 0) AS avg_cp_loss,
              ROUND(AVG(m.move_number), 1) AS avg_move_num,
              MIN(g.id) AS sample_game_id,
              GROUP_CONCAT(DISTINCT m.best_move_san) AS suggested_responses,
              GROUP_CONCAT(DISTINCT m.san) AS your_blunder_moves
            FROM game_moves m
            JOIN games g ON g.id = m.game_id
            WHERE ${moveConds.join(' AND ')}
              AND m.classification IN ('blunder', 'mistake')
              AND m.opponent_prev_san IS NOT NULL
            GROUP BY m.opponent_prev_san, g.structure_tag, g.user_color
            ORDER BY blunders DESC, error_count DESC, avg_cp_loss DESC
            LIMIT 20`,
      args: moveArgs,
    });

    const nemesisMoves = nemesisRes.rows.map((r) => ({
      opponentMove: String(r.opp_move),
      structureTag: String(r.structure_tag),
      userColor: String(r.user_color),
      errorCount: Number(r.error_count),
      blunders: Number(r.blunders),
      mistakes: Number(r.mistakes),
      avgCpLoss: Number(r.avg_cp_loss),
      avgMoveNumber: Number(r.avg_move_num),
      sampleGameId: String(r.sample_game_id),
      suggestedResponses: r.suggested_responses
        ? String(r.suggested_responses).split(',').slice(0, 3)
        : [],
      yourBlunderMoves: r.your_blunder_moves
        ? String(r.your_blunder_moves).split(',').slice(0, 3)
        : [],
    }));

    // 2. Phase Breakdown
    const phaseRes = await db.execute({
      sql: `SELECT
              m.phase AS phase,
              COUNT(*) AS moves,
              ROUND(AVG(m.cp_loss), 1) AS avg_cp_loss,
              SUM(CASE WHEN m.classification = 'blunder' THEN 1 ELSE 0 END) AS blunders,
              SUM(CASE WHEN m.classification = 'mistake' THEN 1 ELSE 0 END) AS mistakes,
              SUM(CASE WHEN m.classification = 'inaccuracy' THEN 1 ELSE 0 END) AS inaccuracies
            FROM game_moves m
            JOIN games g ON g.id = m.game_id
            WHERE ${moveConds.join(' AND ')}
            GROUP BY m.phase`,
      args: moveArgs,
    });

    const phaseOrder = ['opening', 'middlegame', 'endgame'];
    const phaseBreakdown = phaseOrder.map((p) => {
      const row = phaseRes.rows.find((r) => r.phase === p);
      return {
        phase: p,
        label: p === 'opening' ? 'Apertura' : p === 'middlegame' ? 'Medio Juego' : 'Final',
        moves: row ? Number(row.moves) : 0,
        avgCpLoss: row ? Number(row.avg_cp_loss) : 0,
        blunders: row ? Number(row.blunders) : 0,
        mistakes: row ? Number(row.mistakes) : 0,
        inaccuracies: row ? Number(row.inaccuracies) : 0,
      };
    });

    // 3. Move-number blunder curve (where in your KID/KIA games do errors spike?)
    const curveRes = await db.execute({
      sql: `SELECT
              CASE
                WHEN m.move_number <= 5 THEN '1-5'
                WHEN m.move_number <= 10 THEN '6-10'
                WHEN m.move_number <= 15 THEN '11-15'
                WHEN m.move_number <= 20 THEN '16-20'
                WHEN m.move_number <= 30 THEN '21-30'
                ELSE '31+'
              END AS bucket,
              COUNT(*) AS moves,
              ROUND(AVG(m.cp_loss), 1) AS avg_cp_loss,
              SUM(CASE WHEN m.classification = 'blunder' THEN 1 ELSE 0 END) AS blunders,
              SUM(CASE WHEN m.classification = 'mistake' THEN 1 ELSE 0 END) AS mistakes
            FROM game_moves m
            JOIN games g ON g.id = m.game_id
            WHERE ${moveConds.join(' AND ')}
            GROUP BY bucket`,
      args: moveArgs,
    });

    const bucketOrder = ['1-5', '6-10', '11-15', '16-20', '21-30', '31+'];
    const moveNumberCurve = bucketOrder.map((b) => {
      const row = curveRes.rows.find((r) => r.bucket === b);
      return {
        bucket: b,
        moves: row ? Number(row.moves) : 0,
        avgCpLoss: row ? Number(row.avg_cp_loss) : 0,
        blunders: row ? Number(row.blunders) : 0,
        mistakes: row ? Number(row.mistakes) : 0,
      };
    });

    // 4. Top costly blunders to jump straight into training
    const topBlundersRes = await db.execute({
      sql: `SELECT
              d.id AS drill_id, d.game_id, d.fen, d.user_color, d.move_number,
              d.opponent_prev_san, d.played_san, d.best_san, d.cp_loss,
              d.classification, d.opening_name, d.structure_tag, d.phase,
              d.opponent_username, d.solved_count, d.attempts
            FROM drills d
            WHERE d.username = ?
              ${structureFilter ? 'AND d.structure_tag = ?' : ''}
              ${colorFilter === 'white' || colorFilter === 'black' ? 'AND d.user_color = ?' : ''}
            ORDER BY d.cp_loss DESC
            LIMIT 12`,
      args: [
        username,
        ...(structureFilter ? [structureFilter] : []),
        ...(colorFilter === 'white' || colorFilter === 'black' ? [colorFilter] : []),
      ],
    });

    const topBlunders = topBlundersRes.rows.map((r) => ({
      drillId: Number(r.drill_id),
      gameId: String(r.game_id),
      fen: String(r.fen),
      userColor: String(r.user_color),
      moveNumber: Number(r.move_number),
      opponentPrevSan: r.opponent_prev_san ? String(r.opponent_prev_san) : null,
      playedSan: String(r.played_san),
      bestSan: String(r.best_san),
      cpLoss: Number(r.cp_loss),
      classification: String(r.classification),
      openingName: String(r.opening_name),
      structureTag: String(r.structure_tag),
      phase: String(r.phase),
      opponentUsername: String(r.opponent_username),
      solvedCount: Number(r.solved_count),
      attempts: Number(r.attempts),
    }));

    // All distinct structure tags for filter dropdown
    const allStructuresRes = await db.execute({
      sql: `SELECT structure_tag, COUNT(*) as cnt
            FROM games WHERE username = ?
            GROUP BY structure_tag ORDER BY cnt DESC`,
      args: [username],
    });
    const availableStructures = allStructuresRes.rows.map((r) => ({
      tag: String(r.structure_tag),
      count: Number(r.cnt),
    }));

    // Recent 12 games for the Chess.com-style Game History table on Overview
    const recentGames = [...games]
      .reverse()
      .slice(0, 12)
      .map((g) => ({
        id: String(g.id),
        timeClass: String(g.time_class),
        endTime: Number(g.end_time),
        userColor: String(g.user_color) as 'white' | 'black',
        userRating: Number(g.user_rating),
        opponentUsername: String(g.opponent_username),
        opponentRating: Number(g.opponent_rating),
        result: String(g.result) as 'win' | 'loss' | 'draw',
        termination: String(g.termination),
        openingName: String(g.opening_name),
        structureTag: String(g.structure_tag),
        chesscomAccuracy: g.chesscom_accuracy !== null ? Number(g.chesscom_accuracy) : null,
        sfAccuracy: g.sf_accuracy !== null ? Number(g.sf_accuracy) : null,
        blundersCount: Number(g.blunders_count),
        mistakesCount: Number(g.mistakes_count),
        movesCount: Number(g.moves_count),
        analyzedAt: g.analyzed_at !== null ? Number(g.analyzed_at) : null,
      }));

    return NextResponse.json({
      activeUsername: username,
      players,
      activePlayer,
      openingsInDb,
      availableStructures,
      summary: {
        totalGames,
        analyzedGames: analyzedGames.length,
        unanalyzedGames: totalGames - analyzedGames.length,
        wins,
        losses,
        draws,
        winRate: totalGames > 0 ? Math.round((wins / totalGames) * 100) : 0,
        avgSfAccuracy,
        avgChesscomAccuracy,
        totalBlunders,
        totalMistakes,
        totalInaccuracies,
        blundersPerGame:
          analyzedGames.length > 0
            ? Number((totalBlunders / analyzedGames.length).toFixed(2))
            : null,
        colorStats,
      },
      recentGames,
      ratingTrend,
      structureBreakdown,
      openingBreakdown,
      nemesisMoves,
      phaseBreakdown,
      moveNumberCurve,
      topBlunders,
    });
  } catch (err) {
    console.error('GET /api/analytics error:', err);
    return NextResponse.json({ error: 'Error al calcular estadísticas' }, { status: 500 });
  }
}

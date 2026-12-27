import { createClient, type Client } from '@libsql/client';
import fs from 'node:fs';
import path from 'node:path';

let clientInstance: Client | null = null;
let schemaInitialized = false;

export function getDb(): Client {
  if (!clientInstance) {
    const url = process.env.DATABASE_URL || `file:${path.join(process.cwd(), 'data', 'chess-coach.db')}`;
    if (url.startsWith('file:')) {
      const filePath = url.replace(/^file:/, '');
      const dir = path.dirname(filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }
    clientInstance = createClient({
      url,
      authToken: process.env.DATABASE_AUTH_TOKEN,
    });
  }
  return clientInstance;
}

export async function ensureSchema(): Promise<Client> {
  const db = getDb();
  if (schemaInitialized) return db;

  await db.executeMultiple(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS players (
      username TEXT PRIMARY KEY,
      avatar TEXT,
      country TEXT,
      stats_json TEXT,
      last_synced_at INTEGER,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS openings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      eco TEXT NOT NULL,
      name TEXT NOT NULL,
      family TEXT NOT NULL,
      pgn TEXT NOT NULL,
      epd TEXT NOT NULL,
      uci TEXT NOT NULL,
      ply_count INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_openings_epd ON openings(epd);
    CREATE INDEX IF NOT EXISTS idx_openings_eco ON openings(eco);
    CREATE INDEX IF NOT EXISTS idx_openings_family ON openings(family);

    CREATE TABLE IF NOT EXISTS games (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL,
      url TEXT NOT NULL,
      pgn TEXT NOT NULL,
      time_class TEXT NOT NULL,
      time_control TEXT NOT NULL,
      end_time INTEGER NOT NULL,
      rated INTEGER NOT NULL DEFAULT 1,
      user_color TEXT NOT NULL,
      user_rating INTEGER NOT NULL,
      opponent_username TEXT NOT NULL,
      opponent_rating INTEGER NOT NULL,
      result TEXT NOT NULL,
      termination TEXT NOT NULL,
      eco TEXT NOT NULL DEFAULT '',
      opening_name TEXT NOT NULL DEFAULT 'Unknown',
      opening_family TEXT NOT NULL DEFAULT 'Unknown',
      structure_tag TEXT NOT NULL DEFAULT 'Otro',
      chesscom_accuracy REAL,
      sf_accuracy REAL,
      blunders_count INTEGER NOT NULL DEFAULT 0,
      mistakes_count INTEGER NOT NULL DEFAULT 0,
      inaccuracies_count INTEGER NOT NULL DEFAULT 0,
      moves_count INTEGER NOT NULL DEFAULT 0,
      analyzed_at INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_games_username_time ON games(username, end_time DESC);
    CREATE INDEX IF NOT EXISTS idx_games_opening ON games(username, opening_family);
    CREATE INDEX IF NOT EXISTS idx_games_structure ON games(username, structure_tag);

    CREATE TABLE IF NOT EXISTS game_moves (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      game_id TEXT NOT NULL,
      ply INTEGER NOT NULL,
      move_number INTEGER NOT NULL,
      color TEXT NOT NULL,
      san TEXT NOT NULL,
      uci TEXT NOT NULL,
      fen_before TEXT NOT NULL,
      fen_after TEXT NOT NULL,
      epd_after TEXT NOT NULL,
      opponent_prev_san TEXT,
      opponent_prev_uci TEXT,
      eval_before REAL NOT NULL,
      eval_after REAL NOT NULL,
      mate_before INTEGER,
      mate_after INTEGER,
      best_move_uci TEXT,
      best_move_san TEXT,
      pv_uci TEXT,
      cp_loss REAL NOT NULL,
      win_pct_before REAL NOT NULL,
      win_pct_after REAL NOT NULL,
      win_pct_loss REAL NOT NULL,
      classification TEXT NOT NULL,
      phase TEXT NOT NULL,
      clock_seconds REAL,
      is_user_move INTEGER NOT NULL,
      FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_moves_game ON game_moves(game_id, ply);
    CREATE INDEX IF NOT EXISTS idx_moves_user_class ON game_moves(is_user_move, classification);
    CREATE INDEX IF NOT EXISTS idx_moves_epd ON game_moves(epd_after);

    CREATE TABLE IF NOT EXISTS drills (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      move_id INTEGER NOT NULL UNIQUE,
      game_id TEXT NOT NULL,
      username TEXT NOT NULL,
      fen TEXT NOT NULL,
      epd TEXT NOT NULL,
      user_color TEXT NOT NULL,
      move_number INTEGER NOT NULL,
      opponent_prev_san TEXT,
      opponent_prev_uci TEXT,
      played_san TEXT NOT NULL,
      best_san TEXT NOT NULL,
      best_uci TEXT NOT NULL,
      pv_uci TEXT,
      eval_before REAL NOT NULL,
      eval_after REAL NOT NULL,
      cp_loss REAL NOT NULL,
      classification TEXT NOT NULL,
      opening_name TEXT NOT NULL,
      opening_family TEXT NOT NULL,
      structure_tag TEXT NOT NULL,
      phase TEXT NOT NULL,
      opponent_username TEXT NOT NULL,
      game_end_time INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      solved_count INTEGER NOT NULL DEFAULT 0,
      streak INTEGER NOT NULL DEFAULT 0,
      next_review_at INTEGER NOT NULL DEFAULT 0,
      last_practiced_at INTEGER,
      FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_drills_user ON drills(username, next_review_at);

    CREATE TABLE IF NOT EXISTS repertoire_lines (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL DEFAULT 'default',
      title TEXT NOT NULL,
      system TEXT NOT NULL,
      color TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'custom',
      pgn TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_rep_lines_user ON repertoire_lines(username, system);

    CREATE TABLE IF NOT EXISTS lesson_progress (
      lesson_id TEXT NOT NULL,
      username TEXT NOT NULL DEFAULT 'default',
      completed_count INTEGER NOT NULL DEFAULT 0,
      best_accuracy INTEGER NOT NULL DEFAULT 0,
      streak INTEGER NOT NULL DEFAULT 0,
      next_review_at INTEGER NOT NULL DEFAULT 0,
      last_practiced_at INTEGER,
      PRIMARY KEY (lesson_id, username)
    );

    CREATE TABLE IF NOT EXISTS daily_puzzle_completions (
      date_key TEXT NOT NULL,
      puzzle_id TEXT NOT NULL,
      username TEXT NOT NULL DEFAULT 'default',
      system TEXT NOT NULL,
      solved INTEGER NOT NULL DEFAULT 1,
      completed_at INTEGER NOT NULL,
      PRIMARY KEY (date_key, puzzle_id, username)
    );

    CREATE TABLE IF NOT EXISTS coach_memory (
      username TEXT NOT NULL,
      topic_key TEXT NOT NULL,
      topic_label TEXT NOT NULL,
      system TEXT NOT NULL,
      category TEXT NOT NULL,
      weakness_score REAL NOT NULL DEFAULT 50,
      mastery_score REAL NOT NULL DEFAULT 50,
      occurrences INTEGER NOT NULL DEFAULT 1,
      mistakes_count INTEGER NOT NULL DEFAULT 0,
      successes_count INTEGER NOT NULL DEFAULT 0,
      last_note TEXT NOT NULL DEFAULT '',
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (username, topic_key)
    );

    CREATE INDEX IF NOT EXISTS idx_coach_memory_user ON coach_memory(username, weakness_score DESC);

    CREATE TABLE IF NOT EXISTS opening_sim_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL,
      system TEXT NOT NULL,
      user_color TEXT NOT NULL,
      opponent_setup TEXT NOT NULL,
      accuracy INTEGER NOT NULL,
      final_eval_cp REAL NOT NULL,
      mistakes INTEGER NOT NULL,
      moves_played INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS coach_chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      thread_key TEXT NOT NULL,
      username TEXT NOT NULL DEFAULT 'default',
      role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
      content TEXT NOT NULL,
      demos_json TEXT NOT NULL DEFAULT '[]',
      fen_snapshot TEXT,
      what_if_line TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_coach_chat_thread ON coach_chat_messages(thread_key, created_at ASC);
  `);

  schemaInitialized = true;
  return db;
}

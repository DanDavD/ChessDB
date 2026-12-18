import fs from 'node:fs';
import path from 'node:path';
import { Chess } from 'chess.js';
import { ensureSchema } from './db';
import { extractOpeningFamily, fenToEpd } from './chess-utils';

let seedingPromise: Promise<number> | null = null;

export async function ensureOpeningsSeeded(): Promise<number> {
  const db = await ensureSchema();
  const countRes = await db.execute('SELECT COUNT(*) as cnt FROM openings');
  const existing = Number(countRes.rows[0]?.cnt ?? 0);
  if (existing > 100) return existing;

  if (seedingPromise) return seedingPromise;

  seedingPromise = (async () => {
    const rawDir = path.join(process.cwd(), 'data', 'openings-raw');
    const files = ['a.tsv', 'b.tsv', 'c.tsv', 'd.tsv', 'e.tsv'];
    const statements: { sql: string; args: (string | number)[] }[] = [];

    for (const file of files) {
      const fullPath = path.join(rawDir, file);
      if (!fs.existsSync(fullPath)) continue;
      const text = fs.readFileSync(fullPath, 'utf-8');
      const lines = text.split(/\r?\n/).slice(1); // skip header

      for (const line of lines) {
        if (!line.trim()) continue;
        const [eco, name, pgn] = line.split('\t');
        if (!eco || !name || !pgn) continue;

        try {
          const chess = new Chess();
          chess.loadPgn(pgn);
          const history = chess.history({ verbose: true });
          const uci = history.map((m) => `${m.from}${m.to}${m.promotion ?? ''}`).join(' ');
          const epd = fenToEpd(chess.fen());
          const family = extractOpeningFamily(name);

          statements.push({
            sql: `INSERT INTO openings (eco, name, family, pgn, epd, uci, ply_count)
                  VALUES (?, ?, ?, ?, ?, ?, ?)`,
            args: [eco.trim(), name.trim(), family, pgn.trim(), epd, uci, history.length],
          });
        } catch {
          // skip any malformed line
        }
      }
    }

    // Batch insert in chunks of 250 inside transactions
    const chunkSize = 250;
    for (let i = 0; i < statements.length; i += chunkSize) {
      const chunk = statements.slice(i, i + chunkSize);
      await db.batch(chunk, 'write');
    }

    return statements.length;
  })();

  try {
    return await seedingPromise;
  } finally {
    seedingPromise = null;
  }
}

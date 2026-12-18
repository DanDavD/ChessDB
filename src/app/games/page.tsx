'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Cpu,
  ExternalLink,
  Loader2,
  Search,
  Star,
  Timer,
} from 'lucide-react';
import { loadSavedUsername } from '@/lib/coach-storage';
import { analyzeGameWithStockfish } from '@/lib/stockfish-client';
import { ResultSquare } from '@/components/ChessComUI';
import type { GameRecord } from '@/lib/types';

export default function GamesPage() {
  const [games, setGames] = useState<GameRecord[]>([]);
  const [activeUsername, setActiveUsername] = useState('');
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [color, setColor] = useState('');
  const [result, setResult] = useState('');
  const [analyzed, setAnalyzed] = useState('');
  const [structure, setStructure] = useState('');

  const [analyzingId, setAnalyzingId] = useState<string | null>(null);
  const [analyzePct, setAnalyzePct] = useState(0);

  const loadGames = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      const saved = loadSavedUsername();
      if (saved) params.set('username', saved);
      if (search) params.set('search', search);
      if (color) params.set('color', color);
      if (result) params.set('result', result);
      if (analyzed) params.set('analyzed', analyzed);
      if (structure) params.set('structure', structure);

      const res = await fetch(`/api/games?${params.toString()}`, { cache: 'no-store' });
      const data = await res.json();
      setActiveUsername(data.activeUsername || '');
      setGames(data.games || []);
    } finally {
      setLoading(false);
    }
  }, [search, color, result, analyzed, structure]);

  useEffect(() => {
    loadGames();
  }, [loadGames]);

  async function handleQuickAnalyze(g: GameRecord) {
    if (analyzingId) return;
    setAnalyzingId(g.id);
    setAnalyzePct(0);
    try {
      await analyzeGameWithStockfish(
        { id: g.id, pgn: g.pgn, userColor: g.userColor },
        { depth: 11, onProgress: (pct) => setAnalyzePct(pct) }
      );
      await loadGames();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Error analyzing game');
    } finally {
      setAnalyzingId(null);
    }
  }

  return (
    <div className="space-y-4">
      {/* Header + Filters (Chess.com Archive Style) */}
      <div className="rounded-lg bg-[#262522] p-4 shadow-md">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <h1 className="text-lg font-black text-white">
              {games.length} Games {activeUsername ? `· ${activeUsername}` : ''}
            </h1>
            <span className="rounded bg-[#312f2c] px-2 py-0.5 text-xs font-semibold text-[#9d9b98]">
              Date: Latest First
            </span>
          </div>
          <Link href="/" className="text-xs font-bold text-[#81b64c] hover:underline">
            ← Back to Overview
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#8b8987]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search opponent, opening, ECO..."
              className="w-full rounded-md border border-[#3d3b37] bg-[#1e1d1a] pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-[#73716e] focus:border-[#81b64c] focus:outline-none"
            />
          </div>

          <select
            value={structure}
            onChange={(e) => setStructure(e.target.value)}
            className="rounded-md border border-[#3d3b37] bg-[#1e1d1a] px-2.5 py-1.5 text-xs font-semibold text-[#d6d5d1]"
          >
            <option value="">All Systems</option>
            <option value="KIA Setup (Blancas)">KIA Setup (Blancas)</option>
            <option value="KID / Pirc Setup (Negras)">KID / Pirc Setup (Negras)</option>
          </select>

          <select
            value={color}
            onChange={(e) => setColor(e.target.value)}
            className="rounded-md border border-[#3d3b37] bg-[#1e1d1a] px-2.5 py-1.5 text-xs font-semibold text-[#d6d5d1]"
          >
            <option value="">Both Colors</option>
            <option value="white">White</option>
            <option value="black">Black</option>
          </select>

          <select
            value={result}
            onChange={(e) => setResult(e.target.value)}
            className="rounded-md border border-[#3d3b37] bg-[#1e1d1a] px-2.5 py-1.5 text-xs font-semibold text-[#d6d5d1]"
          >
            <option value="">All Results</option>
            <option value="win">Wins</option>
            <option value="loss">Losses</option>
            <option value="draw">Draws</option>
          </select>

          <select
            value={analyzed}
            onChange={(e) => setAnalyzed(e.target.value)}
            className="rounded-md border border-[#3d3b37] bg-[#1e1d1a] px-2.5 py-1.5 text-xs font-semibold text-[#d6d5d1]"
          >
            <option value="">Analysis: All</option>
            <option value="yes">Analyzed (SF)</option>
            <option value="no">Unanalyzed</option>
          </select>
        </div>
      </div>

      {/* Chess.com Archive Rows (matches the user's very first screenshot!) */}
      <div className="overflow-hidden rounded-lg bg-[#262522] shadow-md">
        {loading ? (
          <div className="flex items-center justify-center py-16 text-xs text-[#9d9b98]">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#81b64c]" /> Loading games...
          </div>
        ) : games.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#9d9b98]">
            No games match these filters. Sync your account on{' '}
            <Link href="/" className="font-bold text-[#81b64c] underline">
              Overview
            </Link>
            .
          </div>
        ) : (
          <div className="divide-y divide-[#312f2c]">
            {games.map((g) => {
              const isAnalyzingThis = analyzingId === g.id;
              const whiteName = g.userColor === 'white' ? g.username : g.opponentUsername;
              const whiteRating = g.userColor === 'white' ? g.userRating : g.opponentRating;
              const blackName = g.userColor === 'black' ? g.username : g.opponentUsername;
              const blackRating = g.userColor === 'black' ? g.userRating : g.opponentRating;

              const whiteScore =
                g.result === 'draw'
                  ? '½'
                  : (g.userColor === 'white' && g.result === 'win') ||
                      (g.userColor === 'black' && g.result === 'loss')
                    ? '1'
                    : '0';
              const blackScore = g.result === 'draw' ? '½' : whiteScore === '1' ? '0' : '1';

              return (
                <div
                  key={g.id}
                  className="flex flex-col gap-3 px-4 py-3 transition hover:bg-[#312f2c]/80 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-center gap-4">
                    {/* Time control icon */}
                    <div className="flex w-12 shrink-0 flex-col items-center text-[10px] font-semibold text-[#9d9b98]">
                      <Timer className="h-5 w-5 text-[#81b64c]" />
                      <span className="mt-0.5 capitalize">{g.timeClass}</span>
                    </div>

                    {/* Stacked White & Black Players */}
                    <div>
                      <div className="space-y-0.5 text-xs">
                        <div className="flex items-center gap-1.5">
                          <span className="h-2.5 w-2.5 rounded-[2px] bg-[#ebecd0]" />
                          <span
                            className={
                              g.userColor === 'white'
                                ? 'font-bold text-white'
                                : 'font-medium text-[#d6d5d1]'
                            }
                          >
                            {whiteName}
                          </span>
                          <span className="text-[#8b8987]">({whiteRating})</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="h-2.5 w-2.5 rounded-[2px] border border-[#5c5954] bg-[#3b3935]" />
                          <span
                            className={
                              g.userColor === 'black'
                                ? 'font-bold text-white'
                                : 'font-medium text-[#d6d5d1]'
                            }
                          >
                            {blackName}
                          </span>
                          <span className="text-[#8b8987]">({blackRating})</span>
                        </div>
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-[#9d9b98]">
                        <span className="rounded bg-[#312f2c] px-1.5 py-0.5 font-bold text-[#81b64c]">
                          {g.structureTag}
                        </span>
                        <span className="text-[#b3b1ad]">
                          {g.eco ? `${g.eco} · ` : ''}
                          {g.openingName}
                        </span>
                        <span>· {g.movesCount} moves</span>
                        <span>· {g.termination}</span>
                      </div>
                    </div>
                  </div>

                  {/* Right Side: Score + Result Square + Accuracy + Actions */}
                  <div className="flex flex-wrap items-center gap-4 sm:justify-end">
                    <div className="flex items-center gap-2">
                      <div className="flex flex-col font-mono text-xs font-bold leading-tight text-[#d6d5d1]">
                        <span>{whiteScore}</span>
                        <span>{blackScore}</span>
                      </div>
                      <ResultSquare result={g.result} />
                    </div>

                    <div className="w-16 text-center text-xs">
                      {g.analyzedAt ? (
                        <>
                          <div className="font-mono font-black text-white">
                            {g.sfAccuracy?.toFixed(1)}
                          </div>
                          <div className="font-mono text-[10px] font-bold">
                            <span className="text-[#ca3431]">{g.blundersCount}??</span>{' '}
                            <span className="text-[#e58f2a]">{g.mistakesCount}?</span>
                          </div>
                        </>
                      ) : (
                        <span className="font-mono text-[#8b8987]">
                          {g.chesscomAccuracy !== null ? g.chesscomAccuracy.toFixed(1) : '—'}
                        </span>
                      )}
                    </div>

                    <div className="hidden w-24 text-right text-xs text-[#9d9b98] md:block">
                      {new Date(g.endTime * 1000).toLocaleDateString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </div>

                    <div className="flex items-center gap-1.5">
                      {!g.analyzedAt && (
                        <button
                          type="button"
                          disabled={Boolean(analyzingId)}
                          onClick={() => handleQuickAnalyze(g)}
                          className="btn-chess-dark flex items-center gap-1 rounded px-2.5 py-1.5 text-[11px]"
                        >
                          {isAnalyzingThis ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#81b64c]" />{' '}
                              {analyzePct}%
                            </>
                          ) : (
                            <>
                              <Cpu className="h-3.5 w-3.5 text-[#81b64c]" /> Analyze
                            </>
                          )}
                        </button>
                      )}

                      <Link
                        href={`/games/${encodeURIComponent(g.id)}`}
                        className="btn-chess-green flex items-center gap-1 rounded px-3 py-1.5 text-[11px]"
                      >
                        <Star className="h-3 w-3 fill-white" /> Review
                      </Link>

                      <a
                        href={g.url}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded bg-[#312f2c] p-1.5 text-[#9d9b98] hover:text-white"
                        title="Open on Chess.com"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

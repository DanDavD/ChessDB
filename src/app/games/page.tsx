'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Cpu,
  ExternalLink,
  Filter,
  Loader2,
  Play,
  Search,
} from 'lucide-react';
import { loadSavedUsername } from '@/lib/coach-storage';
import { analyzeGameWithStockfish } from '@/lib/stockfish-client';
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
        {
          depth: 11,
          onProgress: (pct) => setAnalyzePct(pct),
        }
      );
      await loadGames();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Error analizando partida');
    } finally {
      setAnalyzingId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-white">
            Historial de Partidas {activeUsername ? `(@${activeUsername})` : ''}
          </h1>
          <p className="text-xs text-slate-400">
            Revisa cualquier partida con Stockfish 19, repite posiciones críticas y consulta al Coach IA.
          </p>
        </div>
        <span className="text-xs text-slate-400">{games.length} partidas mostradas</span>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-[#141922] p-3">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar rival, apertura o código ECO..."
            className="w-full rounded-lg border border-slate-700 bg-slate-900 pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1.5 text-slate-400">
          <Filter className="h-3.5 w-3.5" />
        </div>

        <select
          value={structure}
          onChange={(e) => setStructure(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200"
        >
          <option value="">Todos los sistemas</option>
          <option value="KIA Setup (Blancas)">KIA Setup (Blancas)</option>
          <option value="KID / Pirc Setup (Negras)">KID / Pirc Setup (Negras)</option>
        </select>

        <select
          value={color}
          onChange={(e) => setColor(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200"
        >
          <option value="">Ambos colores</option>
          <option value="white">Blancas</option>
          <option value="black">Negras</option>
        </select>

        <select
          value={result}
          onChange={(e) => setResult(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200"
        >
          <option value="">Todos los resultados</option>
          <option value="win">Victorias</option>
          <option value="loss">Derrotas</option>
          <option value="draw">Tablas</option>
        </select>

        <select
          value={analyzed}
          onChange={(e) => setAnalyzed(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200"
        >
          <option value="">Análisis: Todos</option>
          <option value="yes">Analizadas (SF)</option>
          <option value="no">Sin analizar</option>
        </select>
      </div>

      {/* Games Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#141922]">
        {loading ? (
          <div className="flex items-center justify-center py-16 text-xs text-slate-400">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-emerald-400" /> Cargando partidas...
          </div>
        ) : games.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            No se encontraron partidas con esos filtros. Sincroniza tu cuenta en el{' '}
            <Link href="/" className="text-emerald-400 underline">
              Dashboard
            </Link>
            .
          </div>
        ) : (
          <div className="divide-y divide-slate-800/80">
            {games.map((g) => {
              const isAnalyzingThis = analyzingId === g.id;
              return (
                <div
                  key={g.id}
                  className="flex flex-col gap-3 px-4 py-3.5 transition hover:bg-slate-800/30 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-start gap-3">
                    {/* Result Badge */}
                    <div
                      className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${
                        g.result === 'win'
                          ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                          : g.result === 'loss'
                            ? 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/40'
                            : 'bg-slate-700/60 text-slate-300 ring-1 ring-slate-600'
                      }`}
                    >
                      {g.result === 'win' ? 'W' : g.result === 'loss' ? 'L' : 'D'}
                    </div>

                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-semibold text-white">
                          {g.userColor === 'white' ? '⬜' : '⬛'} vs {g.opponentUsername}
                        </span>
                        <span className="text-xs text-slate-400">
                          ({g.opponentRating}) · Tu Elo: {g.userRating}
                        </span>
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] uppercase text-slate-400">
                          {g.timeClass}
                        </span>
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                        <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 font-medium text-emerald-300">
                          {g.structureTag}
                        </span>
                        <span className="truncate max-w-xs text-slate-300">
                          {g.eco ? `${g.eco} · ` : ''}
                          {g.openingName}
                        </span>
                        <span>· {g.movesCount} jugadas</span>
                        <span>· {g.termination}</span>
                        <span>
                          · {new Date(g.endTime * 1000).toLocaleDateString('es-ES', {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Right Side Stats + Actions */}
                  <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                    {g.analyzedAt ? (
                      <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/80 px-2.5 py-1 text-xs">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                        <span className="font-semibold text-white">
                          {g.sfAccuracy?.toFixed(1)}%
                        </span>
                        <span className="text-rose-400 font-mono">{g.blundersCount}??</span>
                        <span className="text-amber-400 font-mono">{g.mistakesCount}?</span>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={Boolean(analyzingId)}
                        onClick={() => handleQuickAnalyze(g)}
                        className="flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-1.5 text-xs font-medium text-sky-300 hover:bg-sky-500/20 disabled:opacity-40"
                      >
                        {isAnalyzingThis ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" /> {analyzePct}%
                          </>
                        ) : (
                          <>
                            <Cpu className="h-3.5 w-3.5" /> Analizar SF
                          </>
                        )}
                      </button>
                    )}

                    <Link
                      href={`/games/${encodeURIComponent(g.id)}`}
                      className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                    >
                      <Play className="h-3.5 w-3.5" /> Revisar
                    </Link>

                    <a
                      href={g.url}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-lg border border-slate-700 p-1.5 text-slate-400 hover:text-white"
                      title="Abrir en Chess.com"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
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

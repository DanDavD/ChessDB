'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Cpu,
  Database,
  Dumbbell,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  StopCircle,
  Target,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { analyzeGameWithStockfish } from '@/lib/stockfish-client';
import { loadSavedUsername, saveActiveUsername } from '@/lib/coach-storage';
import { CoachPanel } from '@/components/CoachPanel';
import type { GameRecord } from '@/lib/types';

interface AnalyticsPayload {
  activeUsername: string;
  openingsInDb: number;
  players: { username: string; avatar: string | null; lastSyncedAt: number | null }[];
  activePlayer: {
    username: string;
    avatar: string | null;
    country: string | null;
    stats: Record<string, { last?: { rating?: number }; best?: { rating?: number } }> | null;
    lastSyncedAt: number | null;
  } | null;
  availableStructures?: { tag: string; count: number }[];
  summary: {
    totalGames: number;
    analyzedGames: number;
    unanalyzedGames: number;
    wins: number;
    losses: number;
    draws: number;
    winRate: number;
    avgSfAccuracy: number | null;
    avgChesscomAccuracy: number | null;
    totalBlunders: number;
    totalMistakes: number;
    totalInaccuracies: number;
    blundersPerGame: number | null;
    colorStats: {
      white: { games: number; wins: number; losses: number; draws: number; winRate: number };
      black: { games: number; wins: number; losses: number; draws: number; winRate: number };
    };
  } | null;
  ratingTrend?: {
    id: string;
    date: string;
    rating: number;
    result: string;
    structureTag: string;
    openingFamily: string;
  }[];
  structureBreakdown?: {
    structureTag: string;
    color: string;
    games: number;
    wins: number;
    losses: number;
    draws: number;
    winRate: number;
    analyzed: number;
    avgAccuracy: number | null;
    blundersPerGame: number | null;
    mistakesPerGame: number | null;
  }[];
  openingBreakdown?: {
    openingFamily: string;
    color: string;
    games: number;
    wins: number;
    losses: number;
    draws: number;
    winRate: number;
    analyzed: number;
    avgAccuracy: number | null;
    blundersPerGame: number | null;
  }[];
  nemesisMoves?: {
    opponentMove: string;
    structureTag: string;
    userColor: string;
    errorCount: number;
    blunders: number;
    mistakes: number;
    avgCpLoss: number;
    avgMoveNumber: number;
    sampleGameId: string;
    suggestedResponses: string[];
    yourBlunderMoves: string[];
  }[];
  phaseBreakdown?: {
    phase: string;
    label: string;
    moves: number;
    avgCpLoss: number;
    blunders: number;
    mistakes: number;
    inaccuracies: number;
  }[];
  moveNumberCurve?: {
    bucket: string;
    moves: number;
    avgCpLoss: number;
    blunders: number;
    mistakes: number;
  }[];
  topBlunders?: {
    drillId: number;
    gameId: string;
    userColor: string;
    moveNumber: number;
    opponentPrevSan: string | null;
    playedSan: string;
    bestSan: string;
    cpLoss: number;
    classification: string;
    openingName: string;
    structureTag: string;
    phase: string;
    opponentUsername: string;
    solvedCount: number;
  }[];
}

export default function DashboardPage() {
  const [usernameInput, setUsernameInput] = useState('SeriousDaniel');
  const [months, setMonths] = useState(6);
  const [structureFilter, setStructureFilter] = useState('');
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState('');
  const [error, setError] = useState('');

  // Batch Stockfish analysis state
  const [analyzing, setAnalyzing] = useState(false);
  const [batchLimit, setBatchLimit] = useState(5);
  const [analysisDepth, setAnalysisDepth] = useState(11);
  const [batchProgress, setBatchProgress] = useState<{
    currentGame: number;
    totalGames: number;
    opponent: string;
    percent: number;
  } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const fetchAnalytics = useCallback(async (userOverride?: string, structOverride?: string) => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      const targetUser = userOverride ?? loadSavedUsername();
      if (targetUser) params.set('username', targetUser);
      if (structOverride !== undefined ? structOverride : structureFilter) {
        params.set('structure', structOverride !== undefined ? structOverride : structureFilter);
      }
      const res = await fetch(`/api/analytics?${params.toString()}`, { cache: 'no-store' });
      const json = (await res.json()) as AnalyticsPayload;
      setData(json);
      if (json.activeUsername) {
        setUsernameInput(json.activeUsername);
        saveActiveUsername(json.activeUsername);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error cargando dashboard');
    } finally {
      setLoading(false);
    }
  }, [structureFilter]);

  useEffect(() => {
    const saved = loadSavedUsername();
    if (saved) setUsernameInput(saved);
    fetchAnalytics(saved || undefined, '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSync(e: React.FormEvent) {
    e.preventDefault();
    const u = usernameInput.trim();
    if (!u) return;
    setSyncing(true);
    setError('');
    setSyncMessage('');
    try {
      const res = await fetch('/api/chesscom/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: u, months }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'No se pudo sincronizar con Chess.com');
      } else {
        saveActiveUsername(json.username);
        setSyncMessage(
          `Sincronizado @${json.displayName}: ${json.totalGamesCount} partidas en tu DB (${json.newGamesCount} nuevas) y ${json.openingsInDb.toLocaleString()} aperturas ECO listas.`
        );
        setStructureFilter('');
        await fetchAnalytics(json.username, '');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error de red');
    } finally {
      setSyncing(false);
    }
  }

  async function handleBatchAnalyze() {
    if (!data?.activeUsername || analyzing) return;
    setAnalyzing(true);
    setError('');
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const params = new URLSearchParams({
        username: data.activeUsername,
        analyzed: 'no',
        limit: String(batchLimit),
      });
      if (structureFilter) params.set('structure', structureFilter);

      const res = await fetch(`/api/games?${params.toString()}`, { cache: 'no-store' });
      const json = await res.json();
      const pending: GameRecord[] = json.games || [];

      if (pending.length === 0) {
        setSyncMessage('Todas las partidas de este filtro ya están analizadas con Stockfish.');
        return;
      }

      for (let i = 0; i < pending.length; i++) {
        if (controller.signal.aborted) break;
        const g = pending[i];
        setBatchProgress({
          currentGame: i + 1,
          totalGames: pending.length,
          opponent: g.opponentUsername,
          percent: 0,
        });

        await analyzeGameWithStockfish(
          { id: g.id, pgn: g.pgn, userColor: g.userColor },
          {
            depth: analysisDepth,
            signal: controller.signal,
            onProgress: (percent) => {
              setBatchProgress({
                currentGame: i + 1,
                totalGames: pending.length,
                opponent: g.opponentUsername,
                percent,
              });
            },
          }
        );
      }

      setSyncMessage(
        `Análisis con Stockfish 19 completado. Se actualizaron tus stats, patrones de error y ejercicios.`
      );
      await fetchAnalytics(data.activeUsername, structureFilter);
    } catch (err) {
      if ((err as Error).message !== 'Análisis cancelado') {
        setError(err instanceof Error ? err.message : 'Error analizando con Stockfish');
      }
    } finally {
      setAnalyzing(false);
      setBatchProgress(null);
      abortRef.current = null;
    }
  }

  function handleSelectStructure(tag: string) {
    setStructureFilter(tag);
    fetchAnalytics(data?.activeUsername || undefined, tag);
  }

  const rapidRating = data?.activePlayer?.stats?.chess_rapid?.last?.rating;
  const blitzRating = data?.activePlayer?.stats?.chess_blitz?.last?.rating;
  const summary = data?.summary;

  return (
    <div className="space-y-6">
      {/* Sync + Stockfish Control Header */}
      <section className="rounded-2xl border border-slate-800/90 bg-gradient-to-br from-[#141922] via-[#121822] to-[#0e151d] p-5 shadow-xl">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300 ring-1 ring-emerald-500/30">
                <Database className="h-3 w-3" />
                {data?.openingsInDb ? `${data.openingsInDb.toLocaleString()} aperturas ECO` : 'Base ECO + SQLite'}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-medium text-sky-300 ring-1 ring-sky-500/30">
                <Cpu className="h-3 w-3" /> Stockfish 19 WASM local
              </span>
            </div>
            <h1 className="mt-2 text-xl font-bold tracking-tight text-white sm:text-2xl">
              Centro de Entrenamiento Personal
            </h1>
            <p className="mt-0.5 text-xs text-slate-400">
              Conecta tu usuario de Chess.com, analiza tus partidas con Stockfish y descubre qué jugadas rivales te hacen blunderear en tus estructuras KID y KIA.
            </p>
          </div>

          <form onSubmit={handleSync} className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={usernameInput}
              onChange={(e) => setUsernameInput(e.target.value)}
              placeholder="Usuario de Chess.com (ej: SeriousDaniel)"
              className="w-52 rounded-lg border border-slate-700 bg-slate-900/90 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            />
            <select
              value={months}
              onChange={(e) => setMonths(Number(e.target.value))}
              className="rounded-lg border border-slate-700 bg-slate-900/90 px-2.5 py-2 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
              title="Meses a sincronizar"
            >
              <option value={3}>Últimos 3 meses</option>
              <option value={6}>Últimos 6 meses</option>
              <option value={12}>Último año</option>
            </select>
            <button
              type="submit"
              disabled={syncing}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
            >
              {syncing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Sincronizando...
                </>
              ) : (
                <>
                  <RefreshCw className="h-4 w-4" /> Sincronizar Chess.com
                </>
              )}
            </button>
          </form>
        </div>

        {/* Batch Stockfish Runner Bar */}
        {summary && summary.totalGames > 0 && (
          <div className="mt-4 flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="font-semibold text-white">
                Motor Stockfish 19:
              </span>
              <span className="text-slate-400">
                <strong className="text-emerald-400">{summary.analyzedGames}</strong> analizadas /{' '}
                <strong className="text-amber-300">{summary.unanalyzedGames}</strong> pendientes
              </span>
              <select
                value={batchLimit}
                onChange={(e) => setBatchLimit(Number(e.target.value))}
                disabled={analyzing}
                className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200"
              >
                <option value={3}>Lote de 3 partidas</option>
                <option value={5}>Lote de 5 partidas</option>
                <option value={10}>Lote de 10 partidas</option>
                <option value={25}>Lote de 25 partidas</option>
              </select>
              <select
                value={analysisDepth}
                onChange={(e) => setAnalysisDepth(Number(e.target.value))}
                disabled={analyzing}
                className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200"
              >
                <option value={10}>Profundidad 10 (Rápido)</option>
                <option value={11}>Profundidad 11 (Equilibrado)</option>
                <option value={13}>Profundidad 13 (Preciso)</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              {analyzing ? (
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="flex items-center gap-1.5 rounded-lg bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-300 ring-1 ring-rose-500/40 hover:bg-rose-500/30"
                >
                  <StopCircle className="h-3.5 w-3.5" /> Detener análisis
                </button>
              ) : (
                <button
                  type="button"
                  disabled={summary.unanalyzedGames === 0}
                  onClick={handleBatchAnalyze}
                  className="flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-40"
                >
                  <Cpu className="h-3.5 w-3.5" /> Analizar pendientes con Stockfish
                </button>
              )}
            </div>
          </div>
        )}

        {batchProgress && (
          <div className="mt-3 rounded-lg border border-sky-500/30 bg-sky-500/10 p-3">
            <div className="mb-1.5 flex items-center justify-between text-xs text-sky-200">
              <span className="flex items-center gap-2">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Analizando partida {batchProgress.currentGame}/{batchProgress.totalGames} vs{' '}
                <strong>{batchProgress.opponent}</strong>
              </span>
              <span className="font-mono font-semibold">{batchProgress.percent}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-sky-400 transition-all duration-200"
                style={{ width: `${batchProgress.percent}%` }}
              />
            </div>
          </div>
        )}

        {syncMessage && (
          <div className="mt-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
            {syncMessage}
          </div>
        )}
        {error && (
          <div className="mt-3 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}
      </section>

      {/* Empty state if no user synced yet */}
      {!loading && (!data || !summary || summary.totalGames === 0) && (
        <section className="rounded-2xl border border-dashed border-slate-700 bg-[#141922]/60 p-10 text-center">
          <Trophy className="mx-auto h-10 w-10 text-emerald-400/80" />
          <h2 className="mt-3 text-lg font-semibold text-white">
            Sincroniza tu cuenta de Chess.com para empezar
          </h2>
          <p className="mx-auto mt-1 max-w-lg text-sm text-slate-400">
            Escribe tu usuario arriba (por ejemplo <code className="text-emerald-300">SeriousDaniel</code>) y pulsa <strong>Sincronizar Chess.com</strong>. Importaremos tus partidas, las clasificaremos automáticamente con tu repertorio KID / KIA y podrás analizarlas gratis con Stockfish 19.
          </p>
        </section>
      )}

      {/* Main Dashboard Content */}
      {summary && summary.totalGames > 0 && (
        <>
          {/* Structural Filter Pills (KIA / KID / All) */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-400">Filtrar por sistema:</span>
            <button
              type="button"
              onClick={() => handleSelectStructure('')}
              className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                structureFilter === ''
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
              }`}
            >
              Todas las partidas
            </button>
            {(data?.availableStructures || []).slice(0, 8).map((s) => (
              <button
                key={s.tag}
                type="button"
                onClick={() => handleSelectStructure(s.tag)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  structureFilter === s.tag
                    ? 'bg-emerald-500 text-slate-950'
                    : s.tag.includes('KIA') || s.tag.includes('KID')
                      ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/35 hover:bg-emerald-500/25'
                      : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {s.tag} ({s.count})
              </button>
            ))}
          </div>

          {/* KPI Cards */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <div className="rounded-xl border border-slate-800 bg-[#141922] p-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Rating Chess.com</span>
                <Trophy className="h-4 w-4 text-amber-400" />
              </div>
              <div className="mt-2 text-2xl font-bold text-white">
                {rapidRating ?? blitzRating ?? '—'}
              </div>
              <div className="mt-1 text-[11px] text-slate-400">
                Rapid {rapidRating ?? '—'} · Blitz {blitzRating ?? '—'}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#141922] p-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Winrate ({summary.totalGames} partidas)</span>
                <TrendingUp className="h-4 w-4 text-emerald-400" />
              </div>
              <div className="mt-2 text-2xl font-bold text-emerald-400">{summary.winRate}%</div>
              <div className="mt-1 text-[11px] text-slate-400">
                {summary.wins}W · {summary.losses}L · {summary.draws}D
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#141922] p-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Blancas vs Negras</span>
                <Activity className="h-4 w-4 text-sky-400" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-lg font-bold text-white">
                  ⬜ {summary.colorStats.white.winRate}%
                </span>
                <span className="text-slate-600">/</span>
                <span className="text-lg font-bold text-slate-300">
                  ⬛ {summary.colorStats.black.winRate}%
                </span>
              </div>
              <div className="mt-1 text-[11px] text-slate-400">
                {summary.colorStats.white.games} B · {summary.colorStats.black.games} N
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#141922] p-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Precisión Stockfish</span>
                <Target className="h-4 w-4 text-emerald-400" />
              </div>
              <div className="mt-2 text-2xl font-bold text-white">
                {summary.avgSfAccuracy !== null ? `${summary.avgSfAccuracy}%` : '—'}
              </div>
              <div className="mt-1 text-[11px] text-slate-400">
                {summary.avgChesscomAccuracy !== null
                  ? `Chess.com avg: ${summary.avgChesscomAccuracy}%`
                  : `${summary.analyzedGames} analizadas`}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#141922] p-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Blunders / Partida</span>
                <AlertTriangle className="h-4 w-4 text-rose-400" />
              </div>
              <div className="mt-2 text-2xl font-bold text-rose-400">
                {summary.blundersPerGame !== null ? summary.blundersPerGame : '—'}
              </div>
              <div className="mt-1 text-[11px] text-slate-400">
                {summary.totalBlunders} ?? · {summary.totalMistakes} ? · {summary.totalInaccuracies} ?!
              </div>
            </div>
          </div>

          {/* Nemesis Opponent Moves Section (User's #1 requested insight!) */}
          <section className="rounded-2xl border border-slate-800 bg-[#141922] p-5">
            <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="flex items-center gap-2 text-base font-semibold text-white">
                  <ShieldAlert className="h-5 w-5 text-rose-400" />
                  Movimientos Rivales que más Blundereas
                </h2>
                <p className="text-xs text-slate-400">
                  Detecta qué jugada exacta hace tu rival justo antes de que cometas un blunder o error grave (especialmente útil en tus estructuras repetitivas KID y KIA).
                </p>
              </div>
              <Link
                href="/trainer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/30 hover:bg-emerald-500/25"
              >
                <Dumbbell className="h-3.5 w-3.5" /> Ir al Entrenador Personal
              </Link>
            </div>

            {data?.nemesisMoves && data.nemesisMoves.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-2 pr-3 font-medium">Jugada del Rival</th>
                      <th className="py-2 pr-3 font-medium">Sistema / Color</th>
                      <th className="py-2 pr-3 font-medium">Blunders / Errores</th>
                      <th className="py-2 pr-3 font-medium">Pérdida Media</th>
                      <th className="py-2 pr-3 font-medium">Jugada #</th>
                      <th className="py-2 pr-3 font-medium">Lo que jugaste vs Mejor</th>
                      <th className="py-2 text-right font-medium">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {data.nemesisMoves.slice(0, 10).map((nm, idx) => (
                      <tr key={`${nm.opponentMove}-${nm.structureTag}-${idx}`} className="hover:bg-slate-800/30">
                        <td className="py-2.5 pr-3">
                          <span className="inline-flex items-center rounded-md bg-rose-500/15 px-2 py-0.5 font-mono text-sm font-bold text-rose-300 ring-1 ring-rose-500/30">
                            {nm.opponentMove}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3">
                          <div className="font-medium text-slate-200">{nm.structureTag}</div>
                          <div className="text-[11px] text-slate-500">
                            Jugando con {nm.userColor === 'white' ? 'Blancas' : 'Negras'}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3">
                          <span className="font-semibold text-rose-400">{nm.blunders} ??</span>
                          <span className="mx-1 text-slate-600">·</span>
                          <span className="font-semibold text-amber-400">{nm.mistakes} ?</span>
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-rose-300">
                          -{(nm.avgCpLoss / 100).toFixed(1)} peones
                        </td>
                        <td className="py-2.5 pr-3 text-slate-300">~#{nm.avgMoveNumber}</td>
                        <td className="py-2.5 pr-3">
                          <span className="font-mono text-rose-300">
                            {nm.yourBlunderMoves.join(', ')}
                          </span>
                          <span className="mx-1.5 text-slate-500">→</span>
                          <span className="font-mono font-semibold text-emerald-300">
                            {nm.suggestedResponses.join(', ') || '—'}
                          </span>
                        </td>
                        <td className="py-2.5 text-right">
                          <Link
                            href={`/trainer?opponentMove=${encodeURIComponent(nm.opponentMove)}`}
                            className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500 hover:text-slate-950"
                          >
                            Entrenar <ArrowRight className="h-3 w-3" />
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-700/80 bg-slate-900/40 p-6 text-center text-xs text-slate-400">
                Pulsa <strong className="text-sky-300">&quot;Analizar pendientes con Stockfish&quot;</strong> arriba para poblar automáticamente tu base de datos de blunders y detectar qué jugadas rivales te hacen perder más ventaja.
              </div>
            )}
          </section>

          {/* Charts Row: Rating Trend + Move-Number Error Curve */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-800 bg-[#141922] p-5">
              <h3 className="mb-3 text-sm font-semibold text-white">Evolución de Rating</h3>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data?.ratingTrend || []}>
                    <defs>
                      <linearGradient id="eloFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="date" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                    <YAxis
                      domain={['dataMin - 20', 'dataMax + 20']}
                      tick={{ fill: '#94a3b8', fontSize: 11 }}
                      width={42}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#334155',
                        borderRadius: '0.5rem',
                        fontSize: '12px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="rating"
                      name="Elo"
                      stroke="#10b981"
                      strokeWidth={2}
                      fill="url(#eloFill)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-[#141922] p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">
                  ¿En qué jugada fallas más? (Pérdida media en cp)
                </h3>
                <span className="text-[11px] text-slate-400">Blunders + Mistakes</span>
              </div>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data?.moveNumberCurve || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="bucket" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                    <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} width={36} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#334155',
                        borderRadius: '0.5rem',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="blunders" name="Blunders (??)" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="mistakes" name="Errores (?)" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* KID/KIA Systems + Phase Breakdown */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="rounded-2xl border border-slate-800 bg-[#141922] p-5 lg:col-span-2">
              <h3 className="mb-3 text-sm font-semibold text-white">
                Rendimiento por Sistema & Apertura (KID / KIA / Pirc / Réti)
              </h3>
              <div className="space-y-2.5">
                {(data?.structureBreakdown || []).slice(0, 7).map((s) => (
                  <div
                    key={s.structureTag}
                    className="flex flex-col gap-2 rounded-xl border border-slate-800/80 bg-slate-900/50 p-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-white">{s.structureTag}</span>
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                          {s.games} partidas
                        </span>
                      </div>
                      <div className="mt-1 flex items-center gap-3 text-[11px] text-slate-400">
                        <span className="text-emerald-400">{s.wins}W</span>
                        <span className="text-rose-400">{s.losses}L</span>
                        <span>{s.draws}D</span>
                        {s.avgAccuracy !== null && (
                          <span className="text-sky-300">Precisión SF: {s.avgAccuracy}%</span>
                        )}
                        {s.blundersPerGame !== null && (
                          <span className="text-rose-300">{s.blundersPerGame} ??/partida</span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="h-2 w-28 overflow-hidden rounded-full bg-slate-800">
                        <div
                          className="h-full bg-emerald-500"
                          style={{ width: `${s.winRate}%` }}
                        />
                      </div>
                      <span className="w-10 text-right text-xs font-bold text-white">
                        {s.winRate}%
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-[#141922] p-5">
              <h3 className="mb-3 text-sm font-semibold text-white">Debilidad por Fase</h3>
              <div className="space-y-3">
                {(data?.phaseBreakdown || []).map((p) => (
                  <div
                    key={p.phase}
                    className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-3.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-white">{p.label}</span>
                      <span className="font-mono text-xs text-slate-300">
                        {p.avgCpLoss} cp/jugada
                      </span>
                    </div>
                    <div className="mt-2 flex items-center gap-3 text-xs">
                      <span className="text-rose-400 font-semibold">{p.blunders} Blunders</span>
                      <span className="text-amber-400">{p.mistakes} Errores</span>
                      <span className="text-sky-300">{p.inaccuracies} Imprec.</span>
                    </div>
                  </div>
                ))}
              </div>

              {data?.topBlunders && data.topBlunders.length > 0 && (
                <div className="mt-4">
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Blunders más costosos
                  </h4>
                  <div className="space-y-1.5">
                    {data.topBlunders.slice(0, 4).map((b) => (
                      <Link
                        key={b.drillId}
                        href={`/games/${encodeURIComponent(b.gameId)}`}
                        className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 px-2.5 py-2 text-xs hover:border-emerald-500/40"
                      >
                        <div className="truncate">
                          <span className="font-mono font-bold text-rose-400">
                            #{b.moveNumber} {b.playedSan}??
                          </span>
                          <span className="mx-1 text-slate-500">→</span>
                          <span className="font-mono text-emerald-300">{b.bestSan}</span>
                          <span className="ml-1.5 text-[11px] text-slate-500">
                            vs {b.opponentUsername}
                          </span>
                        </div>
                        <span className="shrink-0 font-mono text-[11px] text-rose-300">
                          -{(b.cpLoss / 100).toFixed(1)}
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Personalized AI Study Plan */}
          <CoachPanel
            mode="study_plan"
            title="Plan de Entrenamiento Semanal con Coach IA"
            buttonLabel="Generar diagnóstico y plan con IA"
            context={{
              username: data?.activeUsername,
              activeFilter: structureFilter || 'Todas las partidas',
              summary,
              structureBreakdown: data?.structureBreakdown?.slice(0, 6),
              nemesisMoves: data?.nemesisMoves?.slice(0, 8),
              phaseBreakdown: data?.phaseBreakdown,
              moveNumberCurve: data?.moveNumberCurve,
            }}
          />
        </>
      )}

      {loading && !data && (
        <div className="flex items-center justify-center py-20 text-sm text-slate-400">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-400" /> Cargando tu base de datos...
        </div>
      )}
    </div>
  );
}

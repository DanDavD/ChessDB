'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  Brain,
  Clock,
  Cpu,
  Crown,
  Flame,
  GraduationCap,
  Loader2,
  Puzzle,
  RefreshCw,
  ShieldAlert,
  StopCircle,
  Swords,
  Timer,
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
import { analyzeGamesInParallel } from '@/lib/stockfish-client';
import { loadSavedUsername, saveActiveUsername } from '@/lib/coach-storage';
import { CoachPanel } from '@/components/CoachPanel';
import { CoachAvatar, PawnAvatar, ResultSquare } from '@/components/ChessComUI';
import type { GameRecord } from '@/lib/types';
import type { CoachMemoryItem } from '@/lib/player-memory';

interface RecentGameRow {
  id: string;
  timeClass: string;
  endTime: number;
  userColor: 'white' | 'black';
  userRating: number;
  opponentUsername: string;
  opponentRating: number;
  result: 'win' | 'loss' | 'draw';
  termination: string;
  openingName: string;
  structureTag: string;
  chesscomAccuracy: number | null;
  sfAccuracy: number | null;
  blundersCount: number;
  mistakesCount: number;
  movesCount: number;
  analyzedAt: number | null;
}

interface AnalyticsPayload {
  activeUsername: string;
  openingsInDb: number;
  players: { username: string; avatar: string | null; lastSyncedAt: number | null }[];
  activePlayer: {
    username: string;
    avatar: string | null;
    country: string | null;
    stats: Record<
      string,
      { last?: { rating?: number }; best?: { rating?: number }; highest?: { rating?: number } }
    > | null;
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
  recentGames?: RecentGameRow[];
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

type ProfileTab = 'overview' | 'stats' | 'nemesis' | 'coach';

export default function DashboardPage() {
  const [usernameInput, setUsernameInput] = useState('SeriousDaniel');
  const [months, setMonths] = useState(6);
  const [structureFilter, setStructureFilter] = useState('');
  const [activeTab, setActiveTab] = useState<ProfileTab>('overview');
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState('');
  const [error, setError] = useState('');

  // Batch Stockfish analysis state
  const [analyzing, setAnalyzing] = useState(false);
  const [batchLimit, setBatchLimit] = useState(10);
  const [analysisDepth, setAnalysisDepth] = useState(10);
  const [memoryData, setMemoryData] = useState<{
    weaknesses: CoachMemoryItem[];
    strengths: CoachMemoryItem[];
  } | null>(null);
  const [batchProgress, setBatchProgress] = useState<{
    currentGame: number;
    totalGames: number;
    opponent: string;
    percent: number;
  } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const fetchAnalytics = useCallback(
    async (userOverride?: string, structOverride?: string) => {
      setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams();
        const targetUser = userOverride ?? loadSavedUsername();
        if (targetUser) params.set('username', targetUser);
        const structVal = structOverride !== undefined ? structOverride : structureFilter;
        if (structVal) params.set('structure', structVal);
        const [res, memRes] = await Promise.all([
          fetch(`/api/analytics?${params.toString()}`, { cache: 'no-store' }),
          fetch(`/api/coach-memory${targetUser ? `?username=${encodeURIComponent(targetUser)}` : ''}`, {
            cache: 'no-store',
          }),
        ]);
        const json = (await res.json()) as AnalyticsPayload;
        setData(json);
        if (memRes.ok) {
          const memJson = await memRes.json();
          setMemoryData({
            weaknesses: memJson.weaknesses || [],
            strengths: memJson.strengths || [],
          });
        }
        if (json.activeUsername) {
          setUsernameInput(json.activeUsername);
          saveActiveUsername(json.activeUsername);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Error cargando dashboard');
      } finally {
        setLoading(false);
      }
    },
    [structureFilter]
  );

  useEffect(() => {
    const saved = loadSavedUsername();
    if (saved) setUsernameInput(saved);
    fetchAnalytics(saved || undefined, '');
    const onDataUpdated = () => {
      void fetchAnalytics(loadSavedUsername() || undefined, structureFilter);
    };
    window.addEventListener('chessdb-data-updated', onDataUpdated);
    return () => window.removeEventListener('chessdb-data-updated', onDataUpdated);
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
          `Sincronizado @${json.displayName}: ${json.totalGamesCount} partidas (${json.newGamesCount} nuevas) y ${json.openingsInDb.toLocaleString()} aperturas ECO.`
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
        setSyncMessage('Todas las partidas en este filtro ya están analizadas.');
        return;
      }

      await analyzeGamesInParallel(pending, {
        depth: analysisDepth,
        concurrency: 3,
        signal: controller.signal,
        onBatchProgress: (info) => {
          setBatchProgress({
            currentGame: info.completed,
            totalGames: info.total,
            opponent: info.activeOpponents.join(', ') || 'Stockfish Pool (3x)',
            percent: info.overallPercent,
          });
        },
      });

      setSyncMessage(
        `Análisis paralelo (3x Stockfish 19) completado. Memoria del Coach, stats y puzzles actualizados.`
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
  const tacticsRating = data?.activePlayer?.stats?.tactics?.highest?.rating;
  const summary = data?.summary;
  const ratingDelta =
    data?.ratingTrend && data.ratingTrend.length > 1
      ? data.ratingTrend[data.ratingTrend.length - 1].rating - data.ratingTrend[0].rating
      : 0;

  const kiaStat = data?.structureBreakdown?.find((s) => s.structureTag.includes('KIA'));
  const kidStat = data?.structureBreakdown?.find((s) => s.structureTag.includes('KID'));

  return (
    <div className="space-y-4">
      {/* Chess.com Profile Banner Card (matches Image 3!) */}
      <section className="overflow-hidden rounded-lg bg-[#262522] shadow-md">
        <div className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-4">
            <PawnAvatar size={84} />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Crown className="h-5 w-5 text-[#4b9cd3]" />
                <h1 className="text-2xl font-black tracking-tight text-white">
                  {data?.activeUsername || 'ChessDB'}
                </h1>
                {data?.activePlayer?.country && (
                  <span className="rounded bg-[#383633] px-1.5 py-0.5 text-[11px] font-bold text-[#d6d5d1]">
                    {data.activePlayer.country}
                  </span>
                )}
                <span className="rounded bg-[#312f2c] px-2 py-0.5 text-[11px] font-semibold text-[#81b64c]">
                  KID &amp; KIA Lab
                </span>
              </div>

              <p className="mt-1 text-xs text-[#9d9b98]">
                {summary
                  ? `${summary.totalGames} Games synced · ${summary.analyzedGames} Stockfish analyzed · ${data?.openingsInDb?.toLocaleString() || '3,865'} ECO openings`
                  : 'Connect your Chess.com username to import games and analyze with Stockfish 19'}
              </p>

              <div className="mt-2.5 flex flex-wrap items-center gap-3 text-xs text-[#b3b1ad]">
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#81b64c]" />
                  <strong className="text-white">Stockfish 19 Ready</strong>
                </span>
                {summary && (
                  <span>
                    Winrate <strong className="text-white">{summary.winRate}%</strong> ({summary.wins}W /{' '}
                    {summary.losses}L)
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Sync Controls (top-right, like Edit Profile area in Image 3) */}
          <form onSubmit={handleSync} className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={usernameInput}
              onChange={(e) => setUsernameInput(e.target.value)}
              placeholder="Chess.com username"
              className="w-44 rounded-md border border-[#3d3b37] bg-[#1e1d1a] px-3 py-2 text-xs font-semibold text-white placeholder:text-[#73716e] focus:border-[#81b64c] focus:outline-none"
            />
            <select
              value={months}
              onChange={(e) => setMonths(Number(e.target.value))}
              className="rounded-md border border-[#3d3b37] bg-[#1e1d1a] px-2.5 py-2 text-xs font-semibold text-[#d6d5d1]"
            >
              <option value={3}>3 meses</option>
              <option value={6}>6 meses</option>
              <option value={12}>12 meses</option>
            </select>
            <button
              type="submit"
              disabled={syncing}
              className="btn-chess-dark flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs"
            >
              {syncing ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Syncing...
                </>
              ) : (
                <>
                  <RefreshCw className="h-3.5 w-3.5 text-[#81b64c]" /> Sync Chess.com
                </>
              )}
            </button>
          </form>
        </div>

        {/* Chess.com Profile Sub-Tabs (Overview | Stats | Nemesis | AI Coach) */}
        <div className="flex items-center gap-6 border-t border-[#34322e] px-5">
          {(
            [
              { id: 'overview', label: 'Overview' },
              { id: 'stats', label: 'Stats & KID/KIA' },
              { id: 'nemesis', label: 'Nemesis Moves' },
              { id: 'coach', label: 'AI Coach Plan' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`relative py-3 text-[13px] font-bold transition ${
                activeTab === t.id ? 'text-white' : 'text-[#9d9b98] hover:text-white'
              }`}
            >
              {t.label}
              {activeTab === t.id && (
                <span className="absolute inset-x-0 bottom-0 h-[3px] rounded-t bg-[#81b64c]" />
              )}
            </button>
          ))}
        </div>
      </section>

      {/* Alerts / Messages */}
      {syncMessage && (
        <div className="rounded-md border border-[#81b64c]/40 bg-[#81b64c]/15 px-3.5 py-2 text-xs font-semibold text-[#c9e8a8]">
          {syncMessage}
        </div>
      )}
      {error && (
        <div className="rounded-md border border-[#ca3431]/50 bg-[#ca3431]/15 px-3.5 py-2 text-xs font-semibold text-[#f5b0ae]">
          {error}
        </div>
      )}

      {/* Main Chess.com 2-Column Profile Grid (8 cols left, 4 cols right) */}
      {!loading && (!summary || summary.totalGames === 0) ? (
        <div className="rounded-lg bg-[#262522] p-10 text-center">
          <Trophy className="mx-auto h-10 w-10 text-[#81b64c]" />
          <h2 className="mt-3 text-lg font-bold text-white">Sync your Chess.com account</h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-[#9d9b98]">
            Enter your username above (like <code className="text-white">SeriousDaniel</code>) and click{' '}
            <strong>Sync Chess.com</strong> to build your personal database.
          </p>
        </div>
      ) : (
        summary && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* LEFT MAIN COLUMN (8/12) */}
            <div className="space-y-4 lg:col-span-8">
              {/* Top 2 Sparkline Cards — Exact Chess.com Image 3 Rapid + Puzzles Cards */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-lg bg-[#262522] p-4">
                  <div className="flex items-center gap-3">
                    <Timer className="h-8 w-8 text-[#81b64c]" />
                    <div>
                      <div className="text-xs font-semibold text-[#9d9b98]">Rapid</div>
                      <div className="flex items-baseline gap-2">
                        <span className="text-2xl font-black text-white">
                          {rapidRating ?? '—'}
                        </span>
                        {ratingDelta !== 0 && (
                          <span
                            className={`text-xs font-bold ${
                              ratingDelta > 0 ? 'text-[#81b64c]' : 'text-[#ca3431]'
                            }`}
                          >
                            {ratingDelta > 0 ? `↑ ${ratingDelta}` : `↓ ${Math.abs(ratingDelta)}`}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="mt-2 h-16 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={data?.ratingTrend || []} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
                        <defs>
                          <linearGradient id="chessRapidFill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#65a6c7" stopOpacity={0.35} />
                            <stop offset="95%" stopColor="#65a6c7" stopOpacity={0.02} />
                          </linearGradient>
                        </defs>
                        <XAxis dataKey="id" hide />
                        <YAxis domain={['dataMin - 15', 'dataMax + 15']} hide />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#1e1d1a',
                            borderColor: '#3d3b37',
                            borderRadius: '6px',
                            fontSize: '11px',
                          }}
                        />
                        <Area
                          type="monotone"
                          dataKey="rating"
                          stroke="#7ec2e3"
                          strokeWidth={2}
                          fill="url(#chessRapidFill)"
                          isAnimationActive={false}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="rounded-lg bg-[#262522] p-4">
                  <div className="flex items-center gap-3">
                    <Puzzle className="h-8 w-8 text-[#f58220]" />
                    <div>
                      <div className="text-xs font-semibold text-[#9d9b98]">
                        {summary.avgSfAccuracy !== null ? 'Stockfish Accuracy' : 'Puzzles Rating'}
                      </div>
                      <div className="flex items-baseline gap-2">
                        <span className="text-2xl font-black text-white">
                          {summary.avgSfAccuracy !== null
                            ? `${summary.avgSfAccuracy}%`
                            : (tacticsRating ?? '—')}
                        </span>
                        <span className="text-xs font-bold text-[#81b64c]">
                          {summary.blundersPerGame !== null
                            ? `${summary.blundersPerGame} ??/game`
                            : `${summary.analyzedGames} analyzed`}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-between rounded-md bg-[#1f1e1b] px-3 py-2.5 text-xs">
                    <div className="flex items-center gap-3">
                      <span className="font-bold text-[#ca3431]">{summary.totalBlunders} ??</span>
                      <span className="font-bold text-[#e58f2a]">{summary.totalMistakes} ?</span>
                      <span className="font-bold text-[#f0c15c]">{summary.totalInaccuracies} ?!</span>
                    </div>
                    <Link href="/trainer" className="font-bold text-[#81b64c] hover:underline">
                      Drill now →
                    </Link>
                  </div>
                </div>
              </div>

              {/* Stockfish Batch Analyzer Strip (styled like Image 3's "Daily Games" card!) */}
              <div className="rounded-lg bg-[#262522] p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex items-center gap-2 text-sm font-bold text-white">
                      <Cpu className="h-4 w-4 text-[#81b64c]" />
                      Stockfish 19 Game Analysis ({summary.analyzedGames}/{summary.totalGames})
                    </div>
                    <p className="mt-0.5 text-xs text-[#9d9b98]">
                      {summary.unanalyzedGames > 0
                        ? `You have ${summary.unanalyzedGames} unanalyzed games. Run Stockfish locally to find your KID/KIA blunders.`
                        : 'All games in this filter are analyzed!'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={batchLimit}
                      onChange={(e) => setBatchLimit(Number(e.target.value))}
                      disabled={analyzing}
                      className="rounded-md border border-[#3d3b37] bg-[#1e1d1a] px-2 py-1.5 text-xs font-semibold text-[#d6d5d1]"
                    >
                      <option value={5}>5 games</option>
                      <option value={10}>10 games</option>
                      <option value={25}>25 games</option>
                      <option value={60}>All (3x fast)</option>
                    </select>
                    <select
                      value={analysisDepth}
                      onChange={(e) => setAnalysisDepth(Number(e.target.value))}
                      disabled={analyzing}
                      className="rounded-md border border-[#3d3b37] bg-[#1e1d1a] px-2 py-1.5 text-xs font-semibold text-[#d6d5d1]"
                    >
                      <option value={10}>Depth 10</option>
                      <option value={11}>Depth 11</option>
                      <option value={13}>Depth 13</option>
                    </select>

                    {analyzing ? (
                      <button
                        type="button"
                        onClick={() => abortRef.current?.abort()}
                        className="flex items-center gap-1.5 rounded-md bg-[#ca3431] px-3.5 py-2 text-xs font-bold text-white hover:brightness-110"
                      >
                        <StopCircle className="h-3.5 w-3.5" /> Stop
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={summary.unanalyzedGames === 0}
                        onClick={handleBatchAnalyze}
                        className="btn-chess-green rounded-md px-4 py-2 text-xs"
                      >
                        Analyze
                      </button>
                    )}
                  </div>
                </div>

                {batchProgress && (
                  <div className="mt-3 rounded-md bg-[#1e1d1a] p-2.5">
                    <div className="mb-1 flex items-center justify-between text-xs text-[#d6d5d1]">
                      <span className="flex items-center gap-1.5">
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#81b64c]" />
                        Game {batchProgress.currentGame}/{batchProgress.totalGames} vs{' '}
                        <strong>{batchProgress.opponent}</strong>
                      </span>
                      <span className="font-mono font-bold text-[#81b64c]">
                        {batchProgress.percent}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#383633]">
                      <div
                        className="h-full bg-[#81b64c] transition-all duration-150"
                        style={{ width: `${batchProgress.percent}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* System Filter Pills (KID / KIA / All) */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleSelectStructure('')}
                  className={`rounded-md px-3 py-1.5 text-xs font-bold transition ${
                    structureFilter === ''
                      ? 'bg-[#81b64c] text-white'
                      : 'bg-[#262522] text-[#b3b1ad] hover:bg-[#312f2c] hover:text-white'
                  }`}
                >
                  All Systems
                </button>
                {(data?.availableStructures || []).slice(0, 6).map((s) => (
                  <button
                    key={s.tag}
                    type="button"
                    onClick={() => handleSelectStructure(s.tag)}
                    className={`rounded-md px-3 py-1.5 text-xs font-bold transition ${
                      structureFilter === s.tag
                        ? 'bg-[#81b64c] text-white'
                        : 'bg-[#262522] text-[#b3b1ad] hover:bg-[#312f2c] hover:text-white'
                    }`}
                  >
                    {s.tag} ({s.count})
                  </button>
                ))}
              </div>

              {/* TAB: OVERVIEW -> Chess.com Game History Table + Top Nemesis Preview */}
              {activeTab === 'overview' && (
                <>
                  {/* Nemesis Preview Card */}
                  {data?.nemesisMoves && data.nemesisMoves.length > 0 && (
                    <div className="rounded-lg bg-[#262522] p-4">
                      <div className="mb-3 flex items-center justify-between">
                        <h2 className="flex items-center gap-2 text-sm font-bold text-white">
                          <ShieldAlert className="h-4 w-4 text-[#ca3431]" />
                          Opponent Moves Causing Your Blunders
                        </h2>
                        <button
                          type="button"
                          onClick={() => setActiveTab('nemesis')}
                          className="text-xs font-bold text-[#81b64c] hover:underline"
                        >
                          See all →
                        </button>
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {data.nemesisMoves.slice(0, 4).map((nm, idx) => (
                          <div
                            key={`${nm.opponentMove}-${idx}`}
                            className="flex items-center justify-between rounded-md bg-[#312f2c] px-3 py-2.5"
                          >
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="rounded bg-[#ca3431] px-1.5 py-0.5 font-mono text-xs font-black text-white">
                                  {nm.opponentMove}
                                </span>
                                <span className="text-xs font-bold text-white">
                                  {nm.blunders}?? · {nm.mistakes}?
                                </span>
                                <span className="font-mono text-[11px] text-[#e58f2a]">
                                  -{(nm.avgCpLoss / 100).toFixed(1)}
                                </span>
                              </div>
                              <div className="mt-1 text-[11px] text-[#9d9b98]">
                                {nm.structureTag} · Best:{' '}
                                <span className="font-mono font-bold text-[#81b64c]">
                                  {nm.suggestedResponses[0] || '—'}
                                </span>
                              </div>
                            </div>
                            <Link
                              href={`/trainer?opponentMove=${encodeURIComponent(nm.opponentMove)}`}
                              className="btn-chess-green rounded px-2.5 py-1 text-[11px]"
                            >
                              Train
                            </Link>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Chess.com Exact Game History Table (matches Image 3!) */}
                  <div className="overflow-hidden rounded-lg bg-[#262522]">
                    <div className="flex items-center justify-between border-b border-[#34322e] px-4 py-3">
                      <h2 className="text-sm font-bold text-white">
                        Game History ({summary.totalGames})
                      </h2>
                      <Link
                        href="/games"
                        className="text-xs font-bold text-[#81b64c] hover:underline"
                      >
                        View all games →
                      </Link>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-[#34322e] bg-[#21201d] text-[11px] font-semibold text-[#9d9b98]">
                            <th className="py-2 pl-4 pr-2">Players</th>
                            <th className="px-2 py-2 text-center">Result</th>
                            <th className="px-2 py-2 text-center">Accuracy</th>
                            <th className="px-2 py-2 text-center">Moves</th>
                            <th className="py-2 pl-2 pr-4 text-right">Date</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#312f2c]">
                          {(data?.recentGames || []).map((g) => {
                            const whiteName =
                              g.userColor === 'white' ? data.activeUsername : g.opponentUsername;
                            const whiteRating =
                              g.userColor === 'white' ? g.userRating : g.opponentRating;
                            const blackName =
                              g.userColor === 'black' ? data.activeUsername : g.opponentUsername;
                            const blackRating =
                              g.userColor === 'black' ? g.userRating : g.opponentRating;

                            const whiteScore =
                              g.result === 'draw'
                                ? '½'
                                : (g.userColor === 'white' && g.result === 'win') ||
                                    (g.userColor === 'black' && g.result === 'loss')
                                  ? '1'
                                  : '0';
                            const blackScore =
                              g.result === 'draw' ? '½' : whiteScore === '1' ? '0' : '1';

                            const accDisplay =
                              g.sfAccuracy !== null
                                ? `${g.sfAccuracy.toFixed(1)}`
                                : g.chesscomAccuracy !== null
                                  ? `${g.chesscomAccuracy.toFixed(1)}`
                                  : '—';

                            return (
                              <tr
                                key={g.id}
                                className="transition hover:bg-[#312f2c]/80"
                              >
                                <td className="py-2.5 pl-4 pr-2">
                                  <Link
                                    href={`/games/${encodeURIComponent(g.id)}`}
                                    className="flex items-center gap-3"
                                  >
                                    <div className="flex w-11 shrink-0 flex-col items-center text-[10px] text-[#9d9b98]">
                                      <Timer className="h-4 w-4 text-[#81b64c]" />
                                      <span className="mt-0.5 capitalize">{g.timeClass}</span>
                                    </div>
                                    <div className="space-y-0.5">
                                      <div className="flex items-center gap-1.5">
                                        <span className="h-2.5 w-2.5 rounded-[2px] bg-[#ebecd0]" />
                                        <span
                                          className={
                                            g.userColor === 'white'
                                              ? 'font-bold text-white'
                                              : 'text-[#d6d5d1]'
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
                                              : 'text-[#d6d5d1]'
                                          }
                                        >
                                          {blackName}
                                        </span>
                                        <span className="text-[#8b8987]">({blackRating})</span>
                                      </div>
                                      <div className="text-[10px] text-[#8b8987]">
                                        <span className="text-[#81b64c]">{g.structureTag}</span> ·{' '}
                                        {g.openingName}
                                      </div>
                                    </div>
                                  </Link>
                                </td>

                                <td className="px-2 py-2.5 text-center">
                                  <div className="inline-flex items-center gap-2">
                                    <div className="flex flex-col font-mono text-[11px] font-bold leading-tight text-[#d6d5d1]">
                                      <span>{whiteScore}</span>
                                      <span>{blackScore}</span>
                                    </div>
                                    <ResultSquare result={g.result} />
                                  </div>
                                </td>

                                <td className="px-2 py-2.5 text-center">
                                  <div className="font-mono font-bold text-white">{accDisplay}</div>
                                  {g.analyzedAt && (
                                    <div className="mt-0.5 text-[10px]">
                                      <span className="text-[#ca3431]">{g.blundersCount}??</span>{' '}
                                      <span className="text-[#e58f2a]">{g.mistakesCount}?</span>
                                    </div>
                                  )}
                                </td>

                                <td className="px-2 py-2.5 text-center text-[#b3b1ad]">
                                  {g.movesCount}
                                </td>

                                <td className="py-2.5 pl-2 pr-4 text-right text-[#b3b1ad]">
                                  {new Date(g.endTime * 1000).toLocaleDateString('en-US', {
                                    month: 'short',
                                    day: 'numeric',
                                    year: 'numeric',
                                  })}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}

              {/* TAB: STATS & KID/KIA */}
              {activeTab === 'stats' && (
                <div className="space-y-4">
                  <div className="rounded-lg bg-[#262522] p-4">
                    <h2 className="mb-3 text-sm font-bold text-white">
                      Performance by Opening System (KID / KIA / Pirc / Réti)
                    </h2>
                    <div className="space-y-2">
                      {(data?.structureBreakdown || []).map((s) => (
                        <div
                          key={s.structureTag}
                          className="flex flex-col gap-2 rounded-md bg-[#312f2c] p-3 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div>
                            <div className="font-bold text-white">{s.structureTag}</div>
                            <div className="mt-0.5 flex flex-wrap gap-3 text-[11px] text-[#b3b1ad]">
                              <span>{s.games} games</span>
                              <span className="text-[#81b64c]">{s.wins}W</span>
                              <span className="text-[#ca3431]">{s.losses}L</span>
                              {s.avgAccuracy !== null && (
                                <span className="text-white">SF: {s.avgAccuracy}%</span>
                              )}
                              {s.blundersPerGame !== null && (
                                <span className="text-[#e58f2a]">
                                  {s.blundersPerGame} ??/game
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-3">
                            <div className="h-2.5 w-28 overflow-hidden rounded-full bg-[#1e1d1a]">
                              <div
                                className="h-full bg-[#81b64c]"
                                style={{ width: `${s.winRate}%` }}
                              />
                            </div>
                            <span className="w-10 text-right text-xs font-black text-white">
                              {s.winRate}%
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="rounded-lg bg-[#262522] p-4">
                      <h3 className="mb-3 text-sm font-bold text-white">
                        Blunders by Move Number
                      </h3>
                      <div className="h-52 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={data?.moveNumberCurve || []}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#383633" />
                            <XAxis dataKey="bucket" tick={{ fill: '#9d9b98', fontSize: 11 }} />
                            <YAxis tick={{ fill: '#9d9b98', fontSize: 11 }} width={30} />
                            <Tooltip
                              contentStyle={{
                                backgroundColor: '#1e1d1a',
                                borderColor: '#3d3b37',
                                borderRadius: '6px',
                                fontSize: '12px',
                              }}
                            />
                            <Bar dataKey="blunders" name="Blunders (??)" fill="#ca3431" radius={[3, 3, 0, 0]} />
                            <Bar dataKey="mistakes" name="Mistakes (?)" fill="#e58f2a" radius={[3, 3, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    <div className="rounded-lg bg-[#262522] p-4">
                      <h3 className="mb-3 text-sm font-bold text-white">Weakness by Phase</h3>
                      <div className="space-y-2.5">
                        {(data?.phaseBreakdown || []).map((p) => (
                          <div key={p.phase} className="rounded-md bg-[#312f2c] p-3">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-bold text-white">{p.label}</span>
                              <span className="font-mono text-[#b3b1ad]">
                                {p.avgCpLoss} cp/move
                              </span>
                            </div>
                            <div className="mt-1.5 flex gap-3 text-xs font-bold">
                              <span className="text-[#ca3431]">{p.blunders} ??</span>
                              <span className="text-[#e58f2a]">{p.mistakes} ?</span>
                              <span className="text-[#f0c15c]">{p.inaccuracies} ?!</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB: NEMESIS MOVES */}
              {activeTab === 'nemesis' && (
                <div className="rounded-lg bg-[#262522] p-4">
                  <h2 className="mb-1 text-sm font-bold text-white">
                    Nemesis Opponent Moves — What Punishes Your KID &amp; KIA
                  </h2>
                  <p className="mb-4 text-xs text-[#9d9b98]">
                    Every opponent move that directly triggered your blunders or mistakes in analyzed games.
                  </p>

                  {data?.nemesisMoves && data.nemesisMoves.length > 0 ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-[#34322e] text-[#9d9b98]">
                            <th className="py-2 pr-2">Opponent Move</th>
                            <th className="py-2 pr-2">System</th>
                            <th className="py-2 pr-2">Errors</th>
                            <th className="py-2 pr-2">Avg Loss</th>
                            <th className="py-2 pr-2">Played → Best</th>
                            <th className="py-2 text-right">Drill</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#312f2c]">
                          {data.nemesisMoves.map((nm, idx) => (
                            <tr key={`${nm.opponentMove}-${idx}`} className="hover:bg-[#312f2c]/60">
                              <td className="py-2.5 pr-2">
                                <span className="rounded bg-[#ca3431] px-2 py-0.5 font-mono font-black text-white">
                                  {nm.opponentMove}
                                </span>
                              </td>
                              <td className="py-2.5 pr-2 text-[#d6d5d1]">{nm.structureTag}</td>
                              <td className="py-2.5 pr-2 font-bold">
                                <span className="text-[#ca3431]">{nm.blunders}??</span>{' '}
                                <span className="text-[#e58f2a]">{nm.mistakes}?</span>
                              </td>
                              <td className="py-2.5 pr-2 font-mono text-[#e58f2a]">
                                -{(nm.avgCpLoss / 100).toFixed(1)}
                              </td>
                              <td className="py-2.5 pr-2 font-mono">
                                <span className="text-[#ca3431]">
                                  {nm.yourBlunderMoves.join(', ')}
                                </span>
                                <span className="mx-1 text-[#8b8987]">→</span>
                                <span className="font-bold text-[#81b64c]">
                                  {nm.suggestedResponses.join(', ') || '—'}
                                </span>
                              </td>
                              <td className="py-2.5 text-right">
                                <Link
                                  href={`/trainer?opponentMove=${encodeURIComponent(nm.opponentMove)}`}
                                  className="btn-chess-green inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px]"
                                >
                                  Train <ArrowRight className="h-3 w-3" />
                                </Link>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="rounded-md bg-[#1f1e1b] p-6 text-center text-xs text-[#9d9b98]">
                      Click <strong>Analyze</strong> above to run Stockfish 19 and populate your nemesis moves!
                    </p>
                  )}
                </div>
              )}

              {/* TAB: AI COACH PLAN */}
              {activeTab === 'coach' && (
                <CoachPanel
                  mode="study_plan"
                  headline="Ready for your weekly KID & KIA improvement plan?"
                  buttonLabel="Generate Weekly Study Plan"
                  context={{
                    username: data?.activeUsername,
                    activeFilter: structureFilter || 'All games',
                    summary,
                    structureBreakdown: data?.structureBreakdown?.slice(0, 6),
                    nemesisMoves: data?.nemesisMoves?.slice(0, 8),
                    phaseBreakdown: data?.phaseBreakdown,
                    moveNumberCurve: data?.moveNumberCurve,
                  }}
                />
              )}
            </div>

            {/* RIGHT SIDEBAR COLUMN (4/12 — exact Image 1 & 3 right column!) */}
            <div className="space-y-4 lg:col-span-4">
              {/* Streaks / Repertoire Highlights (exact Image 3 right card!) */}
              <div className="divide-y divide-[#34322e] rounded-lg bg-[#262522]">
                <div className="flex items-center gap-3 p-4">
                  <Flame className="h-7 w-7 shrink-0 text-[#f58220]" />
                  <div>
                    <div className="text-sm font-bold text-white">
                      {summary.totalBlunders + summary.totalMistakes} Personal Drills Ready
                    </div>
                    <div className="text-xs text-[#9d9b98]">
                      Generated from your real blunders
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 p-4">
                  <Crown className="h-7 w-7 shrink-0 text-[#4b9cd3]" />
                  <div>
                    <div className="text-sm font-bold text-white">
                      KIA Setup (White): {kiaStat ? `${kiaStat.winRate}% WR` : `${summary.colorStats.white.winRate}% WR`}
                    </div>
                    <div className="text-xs text-[#9d9b98]">
                      {kiaStat ? `${kiaStat.games} games · ${kiaStat.wins}W / ${kiaStat.losses}L` : `${summary.colorStats.white.games} white games`}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 p-4">
                  <Trophy className="h-7 w-7 shrink-0 text-[#e58f2a]" />
                  <div>
                    <div className="text-sm font-bold text-white">
                      KID / Pirc (Black): {kidStat ? `${kidStat.winRate}% WR` : `${summary.colorStats.black.winRate}% WR`}
                    </div>
                    <div className="text-xs text-[#9d9b98]">
                      {kidStat ? `${kidStat.games} games · ${kidStat.wins}W / ${kidStat.losses}L` : `${summary.colorStats.black.games} black games`}
                    </div>
                  </div>
                </div>
              </div>

              {/* Coach AI Adaptive Memory Card */}
              {memoryData && memoryData.weaknesses.length > 0 && (
                <div className="rounded-lg bg-[#262522] p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-sm font-black text-white">
                      <Brain className="h-4 w-4 text-[#81b64c]" />
                      <span>Coach Memory (Auto-Adaptive)</span>
                    </div>
                    <Link
                      href="/repertoire"
                      className="text-[11px] font-bold text-[#81b64c] hover:underline"
                    >
                      Train →
                    </Link>
                  </div>
                  <p className="text-[11px] text-[#9d9b98]">
                    Lo que la IA recuerda que más te cuesta hoy (se adapta con cada partida):
                  </p>
                  <div className="space-y-1.5">
                    {memoryData.weaknesses.slice(0, 3).map((w) => (
                      <div key={w.topicKey} className="rounded-md bg-[#312f2c] px-3 py-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-white truncate pr-2">{w.topicLabel}</span>
                          <span className="shrink-0 font-mono font-black text-[#e58f2a]">
                            {w.weaknessScore}%
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#1e1d1a]">
                          <div
                            className="h-full bg-[#e58f2a]"
                            style={{ width: `${w.weaknessScore}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Chess.com Practice Menu Action Cards */}
              <div className="space-y-2 rounded-lg bg-[#262522] p-3.5">
                <div className="mb-2 flex items-center justify-center gap-2 pt-1 text-base font-black text-white">
                  <Swords className="h-5 w-5 text-[#81b64c]" />
                  <span>Practice &amp; Train</span>
                </div>

                <Link
                  href="/repertoire"
                  className="flex items-center gap-3.5 rounded-lg bg-gradient-to-r from-[#2e4532] to-[#312f2c] p-3.5 ring-1 ring-[#81b64c]/40 transition hover:brightness-110"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#81b64c] text-sm font-black text-white">
                    KI
                  </div>
                  <div>
                    <div className="text-sm font-bold text-white">KID / KIA Mastery Lab</div>
                    <div className="text-[11px] text-[#c9e8a8]">
                      10-move opening simulator, 5+5 daily puzzles &amp; opening map
                    </div>
                  </div>
                </Link>

                <Link
                  href="/coach"
                  className="flex items-center gap-3.5 rounded-lg bg-[#312f2c] p-3.5 transition hover:bg-[#3b3935]"
                >
                  <CoachAvatar size={40} />
                  <div>
                    <div className="text-sm font-bold text-white">Practice Coach</div>
                    <div className="text-[11px] text-[#9d9b98]">
                      Practice KID/KIA live vs adaptive Bot (+200 Elo)
                    </div>
                  </div>
                </Link>

                <Link
                  href="/trainer"
                  className="flex items-center gap-3.5 rounded-lg bg-[#312f2c] p-3.5 transition hover:bg-[#3b3935]"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#f58220]/20">
                    <Puzzle className="h-6 w-6 text-[#f58220]" />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-white">Blunder Puzzles</div>
                    <div className="text-[11px] text-[#9d9b98]">
                      Fix mistakes from your own Chess.com archive
                    </div>
                  </div>
                </Link>

                <Link
                  href="/openings"
                  className="flex items-center gap-3.5 rounded-lg bg-[#312f2c] p-3.5 transition hover:bg-[#3b3935]"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#3aa6ff]/20">
                    <GraduationCap className="h-6 w-6 text-[#3aa6ff]" />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-white">Opening Database</div>
                    <div className="text-[11px] text-[#9d9b98]">
                      Explore 3,865 ECO lines &amp; your personal move stats
                    </div>
                  </div>
                </Link>

                <Link
                  href="/games"
                  className="flex items-center gap-3.5 rounded-lg bg-[#312f2c] p-3.5 transition hover:bg-[#3b3935]"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#81b64c]/20">
                    <Clock className="h-6 w-6 text-[#81b64c]" />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-white">Game Review</div>
                    <div className="text-[11px] text-[#9d9b98]">
                      Full Stockfish 19 move-by-move review &amp; replay
                    </div>
                  </div>
                </Link>

                <div className="flex items-center justify-center gap-5 pt-2 text-xs font-semibold text-[#9d9b98]">
                  <Link href="/games" className="flex items-center gap-1.5 hover:text-white">
                    <Clock className="h-3.5 w-3.5 text-[#e58f2a]" /> Game History
                  </Link>
                  <Link href="/openings" className="flex items-center gap-1.5 hover:text-white">
                    <BookOpen className="h-3.5 w-3.5 text-[#81b64c]" /> ECO Book
                  </Link>
                </div>
              </div>

              {/* "Your Theme" Decorative Strip (exact Image 3!) */}
              <div className="flex items-center justify-between overflow-hidden rounded-lg bg-[#262522] pl-4">
                <span className="text-xs font-bold text-[#d6d5d1]">Board theme · Classic Green</span>
                <div className="grid grid-cols-4 h-11 w-32">
                  <div className="bg-[#ebecd0]" />
                  <div className="bg-[#779556]" />
                  <div className="bg-[#ebecd0]" />
                  <div className="bg-[#779556]" />
                  <div className="bg-[#779556]" />
                  <div className="bg-[#ebecd0]" />
                  <div className="bg-[#779556]" />
                  <div className="bg-[#ebecd0]" />
                </div>
              </div>
            </div>
          </div>
        )
      )}

      {loading && !data && (
        <div className="flex items-center justify-center py-20 text-sm text-[#9d9b98]">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-[#81b64c]" /> Loading ChessDB...
        </div>
      )}
    </div>
  );
}

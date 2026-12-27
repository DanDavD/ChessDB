'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Cpu, RefreshCw, X } from 'lucide-react';
import { loadSavedUsername, saveActiveUsername } from '@/lib/coach-storage';
import { analyzeGamesInParallel } from '@/lib/stockfish-client';
import type { GameRecord } from '@/lib/types';

const SYNC_INTERVAL_MS = 180_000; // every 3 minutes
const MIN_FOCUS_GAP_MS = 45_000;  // avoid re-syncing more than once per 45s on tab switch

export function AutoSyncProvider() {
  const [toast, setToast] = useState<{
    message: string;
    detail?: string;
    state: 'syncing' | 'analyzing' | 'done';
  } | null>(null);

  const runningRef = useRef(false);
  const lastSyncTimeRef = useRef(0);

  const runSilentSync = useCallback(async (force = false) => {
    if (runningRef.current) return;
    const now = Date.now();
    if (!force && now - lastSyncTimeRef.current < MIN_FOCUS_GAP_MS) return;

    runningRef.current = true;
    lastSyncTimeRef.current = now;

    try {
      let username = loadSavedUsername();
      if (!username) {
        const gRes = await fetch('/api/games?limit=1', { cache: 'no-store' });
        if (gRes.ok) {
          const gData = await gRes.json();
          if (gData.activeUsername) {
            username = gData.activeUsername;
            saveActiveUsername(username);
          }
        }
      }
      if (!username) return;

      const syncRes = await fetch('/api/chesscom/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, months: 2 }),
      });

      if (!syncRes.ok) return;
      const syncData = await syncRes.json();

      // Update sidebar timestamp
      localStorage.setItem('chessdb_last_autosync', String(Date.now()));
      window.dispatchEvent(new Event('chessdb-autosync-tick'));

      if (syncData.newGamesCount > 0) {
        window.dispatchEvent(new Event('chessdb-data-updated'));
        setToast({
          state: 'analyzing',
          message: `+${syncData.newGamesCount} nuevas partidas sincronizadas de Chess.com`,
          detail: 'Analizando automáticamente con Stockfish 19 y actualizando memoria...',
        });

        // Auto-analyze up to 3 newly synced games in the background so Coach Memory stays fresh!
        const pendRes = await fetch(
          `/api/games?username=${encodeURIComponent(username)}&analyzed=no&limit=3`,
          { cache: 'no-store' }
        );
        if (pendRes.ok) {
          const pendData = await pendRes.json();
          const pending: GameRecord[] = pendData.games || [];
          if (pending.length > 0) {
            await analyzeGamesInParallel(pending, { depth: 10, concurrency: 2 });
          }
        }

        // Refresh Coach Memory in DB
        await fetch(`/api/coach-memory?username=${encodeURIComponent(username)}`, {
          cache: 'no-store',
        });

        window.dispatchEvent(new Event('chessdb-data-updated'));
        setToast({
          state: 'done',
          message: `Base actualizada (+${syncData.newGamesCount} partidas)`,
          detail: 'Tu memoria del Coach, Elo objetivo y puzzles diarios ya están al día.',
        });
        setTimeout(() => setToast(null), 6500);
      }
    } catch {
      // silent background failure
    } finally {
      runningRef.current = false;
    }
  }, []);

  useEffect(() => {
    // Initial check 1.5s after mount
    const initTimer = setTimeout(() => {
      void runSilentSync(true);
    }, 1500);

    // Periodic check every 3 minutes
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void runSilentSync(false);
      }
    }, SYNC_INTERVAL_MS);

    // Sync whenever user comes back to ChessDB tab after playing on Chess.com!
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void runSilentSync(false);
      }
    };
    const onManualTrigger = () => {
      void runSilentSync(true);
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('trigger-autosync-now', onManualTrigger);

    return () => {
      clearTimeout(initTimer);
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('trigger-autosync-now', onManualTrigger);
    };
  }, [runSilentSync]);

  if (!toast) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 flex max-w-sm items-start gap-3 rounded-lg border border-[#81b64c]/50 bg-[#262522] p-3.5 shadow-2xl">
      <div className="mt-0.5 shrink-0">
        {toast.state === 'done' ? (
          <CheckCircle2 className="h-5 w-5 text-[#81b64c]" />
        ) : toast.state === 'analyzing' ? (
          <Cpu className="h-5 w-5 animate-pulse text-[#81b64c]" />
        ) : (
          <RefreshCw className="h-5 w-5 animate-spin text-[#81b64c]" />
        )}
      </div>
      <div className="flex-1 text-xs">
        <div className="font-bold text-white">{toast.message}</div>
        {toast.detail && <div className="mt-0.5 text-[#b3b1ad]">{toast.detail}</div>}
      </div>
      <button
        type="button"
        onClick={() => setToast(null)}
        className="rounded p-0.5 text-[#9d9b98] hover:text-white"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

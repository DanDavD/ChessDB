'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Cpu, GitBranch, Loader2, RotateCcw, Swords, Undo2 } from 'lucide-react';
import { fenToEpd, formatEval, uciToSan } from '@/lib/chess-utils';
import { getStockfishEngine } from '@/lib/stockfish-client';
import type { CoachArrow } from '@/lib/kid-kia-curriculum';

interface TreeBranch {
  san: string;
  uci: string;
  games: number;
  wins: number;
  losses: number;
  draws: number;
  pct: number;
  winRate: number;
  sampleGameId: string;
}

interface OpeningMapPanelProps {
  username: string;
  currentFen: string;
  mapColor: 'white' | 'black';
  onChangeColor: (color: 'white' | 'black') => void;
  onPlayBranchSan: (san: string) => void;
  onUndo: () => void;
  onReset: () => void;
  onArrowsUpdate: (arrows: CoachArrow[]) => void;
  onPracticeFromHere: (color: 'white' | 'black') => void;
  effectiveBotElo: number;
}

export function OpeningMapPanel({
  username,
  currentFen,
  mapColor,
  onChangeColor,
  onPlayBranchSan,
  onUndo,
  onReset,
  onArrowsUpdate,
  onPracticeFromHere,
  effectiveBotElo,
}: OpeningMapPanelProps) {
  const [loading, setLoading] = useState(false);
  const [totalReached, setTotalReached] = useState(0);
  const [isUserTurn, setIsUserTurn] = useState(true);
  const [branches, setBranches] = useState<TreeBranch[]>([]);
  const [sfRec, setSfRec] = useState<{ san: string; evalStr: string } | null>(null);
  const [sfLoading, setSfLoading] = useState(false);
  const onArrowsRef = useRef(onArrowsUpdate);
  onArrowsRef.current = onArrowsUpdate;

  const loadTree = useCallback(async () => {
    setLoading(true);
    setSfRec(null);
    try {
      const epd = fenToEpd(currentFen);
      const params = new URLSearchParams({
        color: mapColor,
        epd,
      });
      if (username) params.set('username', username);
      const res = await fetch(`/api/opening-tree?${params.toString()}`, { cache: 'no-store' });
      const data = await res.json();
      const list: TreeBranch[] = data.branches || [];
      setTotalReached(data.totalReached || 0);
      setIsUserTurn(Boolean(data.isUserTurn));
      setBranches(list);

      // Draw proportional colored arrows on the main board!
      const arrows: CoachArrow[] = list.slice(0, 4).map((b) => ({
        startSquare: b.uci.slice(0, 2),
        endSquare: b.uci.slice(2, 4),
        color:
          b.winRate >= 55
            ? 'rgba(129, 182, 76, 0.9)'
            : b.winRate >= 45
              ? 'rgba(240, 193, 92, 0.9)'
              : 'rgba(202, 52, 49, 0.9)',
      }));
      onArrowsRef.current(arrows);
    } finally {
      setLoading(false);
    }
  }, [currentFen, mapColor, username]);

  useEffect(() => {
    void loadTree();
  }, [loadTree]);

  async function askStockfishBest() {
    setSfLoading(true);
    try {
      const ev = await getStockfishEngine().evaluate(currentFen, 12);
      if (ev.bestMove && ev.bestMove.length >= 4) {
        const san = uciToSan(currentFen, ev.bestMove) || ev.bestMove;
        setSfRec({ san, evalStr: formatEval(ev.cp, ev.mate) });
        onArrowsUpdate([
          {
            startSquare: ev.bestMove.slice(0, 2),
            endSquare: ev.bestMove.slice(2, 4),
            color: 'rgba(58, 166, 255, 0.95)',
          },
        ]);
      }
    } finally {
      setSfLoading(false);
    }
  }

  return (
    <div className="space-y-3 rounded-lg bg-[#262522] p-4 shadow-md">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-black text-white">
            <GitBranch className="h-4 w-4 text-[#81b64c]" />
            Mapa Visual de tus Primeras 10 Jugadas
          </h2>
          <p className="text-[11px] text-[#9d9b98]">
            Flechas verdes = alto winrate · rojas = donde pierdes la apertura.
          </p>
        </div>

        <div className="flex rounded-md bg-[#1e1d1a] p-0.5 text-xs font-bold">
          <button
            type="button"
            onClick={() => onChangeColor('black')}
            className={`rounded px-2.5 py-1 transition ${
              mapColor === 'black' ? 'bg-[#81b64c] text-white' : 'text-[#9d9b98] hover:text-white'
            }`}
          >
            ⬛ KID / Pirc
          </button>
          <button
            type="button"
            onClick={() => onChangeColor('white')}
            className={`rounded px-2.5 py-1 transition ${
              mapColor === 'white' ? 'bg-[#81b64c] text-white' : 'text-[#9d9b98] hover:text-white'
            }`}
          >
            ⬜ KIA
          </button>
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onUndo}
          className="btn-chess-dark flex items-center gap-1 rounded px-2.5 py-1.5 text-xs"
        >
          <Undo2 className="h-3.5 w-3.5" /> Atrás
        </button>
        <button
          type="button"
          onClick={onReset}
          className="btn-chess-dark flex items-center gap-1 rounded px-2.5 py-1.5 text-xs"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Inicio
        </button>
        <button
          type="button"
          disabled={sfLoading}
          onClick={askStockfishBest}
          className="btn-chess-dark flex items-center gap-1 rounded px-2.5 py-1.5 text-xs"
        >
          {sfLoading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#3aa6ff]" />
          ) : (
            <Cpu className="h-3.5 w-3.5 text-[#3aa6ff]" />
          )}{' '}
          Mejor respuesta SF
        </button>
        <button
          type="button"
          onClick={() => onPracticeFromHere(mapColor)}
          className="btn-chess-green ml-auto flex items-center gap-1 rounded px-3 py-1.5 text-xs"
        >
          <Swords className="h-3.5 w-3.5" /> Practicar vs Bot {effectiveBotElo}
        </button>
      </div>

      {sfRec && (
        <div className="rounded-md border border-[#3aa6ff]/40 bg-[#3aa6ff]/15 px-3 py-2 text-xs text-white">
          Stockfish recomienda (flecha azul):{' '}
          <strong className="font-mono text-[#7ec2e3]">{sfRec.san}</strong> ({sfRec.evalStr})
        </div>
      )}

      {/* Position Summary */}
      <div className="flex items-center justify-between rounded-md bg-[#1e1d1a] px-3 py-2 text-xs">
        <span className="font-bold text-[#d6d5d1]">
          {isUserTurn ? 'Tu turno en tus partidas:' : 'Qué responden tus rivales aquí:'}
        </span>
        <span className="font-mono font-bold text-[#81b64c]">{totalReached} partidas</span>
      </div>

      {/* Branches */}
      {loading ? (
        <div className="py-10 text-center text-xs text-[#9d9b98]">
          <Loader2 className="mr-1.5 inline h-4 w-4 animate-spin text-[#81b64c]" /> Calculando ramas...
        </div>
      ) : branches.length === 0 ? (
        <div className="rounded-md bg-[#1e1d1a] p-6 text-center text-xs text-[#9d9b98]">
          Ninguna de tus partidas sincronizadas llegó exactamente a esta posición. Pulsa{' '}
          <strong>Atrás</strong> o <strong>Mejor respuesta SF</strong>.
        </div>
      ) : (
        <div className="max-h-[440px] space-y-2 overflow-y-auto pr-1">
          {branches.map((b) => (
            <div
              key={b.uci}
              className="flex items-center justify-between gap-2 rounded-lg bg-[#312f2c] p-2.5 transition hover:bg-[#3a3834]"
            >
              <button
                type="button"
                onClick={() => onPlayBranchSan(b.san)}
                className="flex flex-1 items-center gap-3 text-left"
              >
                <span className="w-14 font-mono text-sm font-black text-white">{b.san}</span>
                <div className="flex-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-[#d6d5d1]">
                      {b.pct}% ({b.games} {b.games === 1 ? 'partida' : 'partidas'})
                    </span>
                    <span
                      className={`font-black ${
                        b.winRate >= 55
                          ? 'text-[#81b64c]'
                          : b.winRate >= 45
                            ? 'text-[#f0c15c]'
                            : 'text-[#ca3431]'
                      }`}
                    >
                      {b.winRate}% WR ({b.wins}W-{b.losses}L)
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#1e1d1a]">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.max(8, b.pct)}%`,
                        backgroundColor:
                          b.winRate >= 55
                            ? '#81b64c'
                            : b.winRate >= 45
                              ? '#f0c15c'
                              : '#ca3431',
                      }}
                    />
                  </div>
                </div>
              </button>

              <Link
                href={`/games/${encodeURIComponent(b.sampleGameId)}`}
                className="shrink-0 rounded bg-[#262522] px-2 py-1 text-[10px] font-bold text-[#9d9b98] hover:text-white"
              >
                Ver
              </Link>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

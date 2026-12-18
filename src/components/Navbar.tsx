'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Crown,
  Dumbbell,
  KeyRound,
  ListChecks,
  X,
  CheckCircle2,
} from 'lucide-react';
import {
  DEFAULT_COACH_SETTINGS,
  loadCoachSettings,
  PROVIDER_MODELS,
  saveCoachSettings,
} from '@/lib/coach-storage';
import type { CoachSettings } from '@/lib/types';

const NAV_ITEMS = [
  { href: '/', label: 'Dashboard', icon: BarChart3 },
  { href: '/games', label: 'Partidas', icon: ListChecks },
  { href: '/trainer', label: 'Entrenador', icon: Dumbbell },
  { href: '/openings', label: 'Aperturas ECO', icon: BookOpen },
];

export function Navbar() {
  const pathname = usePathname();
  const [modalOpen, setModalOpen] = useState(false);
  const [settings, setSettings] = useState<CoachSettings>(DEFAULT_COACH_SETTINGS);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setSettings(loadCoachSettings());
    const openHandler = () => {
      setSettings(loadCoachSettings());
      setModalOpen(true);
    };
    window.addEventListener('open-coach-settings', openHandler);
    return () => window.removeEventListener('open-coach-settings', openHandler);
  }, []);

  const hasKey = settings.apiKey.trim().length > 0;

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    saveCoachSettings(settings);
    setSavedNotice(true);
    setTimeout(() => {
      setSavedNotice(false);
      setModalOpen(false);
    }, 650);
  }

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#0d1117]/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4">
          <Link href="/" className="flex items-center gap-2.5 font-semibold tracking-tight text-white">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-400 ring-1 ring-emerald-500/40">
              <Crown className="h-4 w-4" />
            </div>
            <span className="text-sm sm:text-base">
              ChessCoach <span className="text-emerald-400">Lab</span>
            </span>
          </Link>

          <nav className="flex items-center gap-1">
            {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
              const active = href === '/' ? pathname === '/' : pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium transition ${
                    active
                      ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
                      : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="hidden sm:inline">{label}</span>
                </Link>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              hasKey
                ? 'bg-slate-800/90 text-emerald-300 ring-1 ring-emerald-500/40 hover:bg-slate-800'
                : 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/35 hover:bg-amber-500/25'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            <span className="hidden md:inline">
              {hasKey ? `Coach IA (${settings.provider})` : 'Configurar API Key'}
            </span>
            <span
              className={`h-2 w-2 rounded-full ${hasKey ? 'bg-emerald-400' : 'bg-amber-400'}`}
            />
          </button>
        </div>
      </header>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-700/80 bg-[#141922] p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="h-5 w-5 text-emerald-400" />
                <h2 className="text-base font-semibold text-white">Configurar Coach IA (API Key)</h2>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mb-4 text-xs text-slate-400 leading-relaxed">
              Tu API key se guarda solo en tu navegador (<code className="text-slate-300">localStorage</code>) y se usa únicamente cuando le pides explicaciones o planes de estudio al Coach IA. El análisis con Stockfish 19 funciona 100% gratis sin API key.
            </p>

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">Proveedor</label>
                <div className="grid grid-cols-3 gap-2">
                  {(['gemini', 'openai', 'anthropic'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() =>
                        setSettings((prev) => ({
                          ...prev,
                          provider: p,
                          model: PROVIDER_MODELS[p].models[0],
                        }))
                      }
                      className={`rounded-lg px-3 py-2 text-xs font-medium transition ${
                        settings.provider === p
                          ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/50'
                          : 'bg-slate-900 text-slate-400 ring-1 ring-slate-800 hover:text-slate-200'
                      }`}
                    >
                      {PROVIDER_MODELS[p].label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">Modelo</label>
                <select
                  value={settings.model}
                  onChange={(e) => setSettings((prev) => ({ ...prev, model: e.target.value }))}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                >
                  {PROVIDER_MODELS[settings.provider].models.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">API Key</label>
                <input
                  type="password"
                  value={settings.apiKey}
                  onChange={(e) => setSettings((prev) => ({ ...prev, apiKey: e.target.value }))}
                  placeholder={
                    settings.provider === 'gemini'
                      ? 'AIza...'
                      : settings.provider === 'openai'
                        ? 'sk-...'
                        : 'sk-ant-...'
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => {
                    const cleared = { ...settings, apiKey: '' };
                    setSettings(cleared);
                    saveCoachSettings(cleared);
                  }}
                  className="text-xs text-slate-400 hover:text-rose-400"
                >
                  Limpiar key
                </button>
                <button
                  type="submit"
                  className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
                >
                  {savedNotice ? (
                    <>
                      <CheckCircle2 className="h-4 w-4" /> Guardado
                    </>
                  ) : (
                    'Guardar configuración'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  GraduationCap,
  KeyRound,
  LayoutDashboard,
  Puzzle,
  RefreshCw,
  Search,
  Settings,
  Swords,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  DEFAULT_COACH_SETTINGS,
  loadCoachSettings,
  loadSavedUsername,
  PROVIDER_MODELS,
  saveCoachSettings,
} from '@/lib/coach-storage';
import { isSoundEnabled, setSoundEnabled } from '@/lib/chess-sounds';
import { PawnAvatar } from './ChessComUI';
import type { CoachSettings } from '@/lib/types';

const SIDEBAR_ITEMS = [
  {
    href: '/',
    label: 'Overview',
    icon: LayoutDashboard,
    iconColor: '#81b64c',
  },
  {
    href: '/coach',
    label: 'Practice',
    icon: Swords,
    iconColor: '#e58f2a',
  },
  {
    href: '/trainer',
    label: 'Puzzles',
    icon: Puzzle,
    iconColor: '#f58220',
  },
  {
    href: '/openings',
    label: 'Learn ECO',
    icon: GraduationCap,
    iconColor: '#3aa6ff',
  },
  {
    href: '/games',
    label: 'Games',
    icon: Clock,
    iconColor: '#96bc4b',
  },
];

export function Sidebar() {
  const pathname = usePathname();
  const [modalOpen, setModalOpen] = useState(false);
  const [settings, setSettings] = useState<CoachSettings>(DEFAULT_COACH_SETTINGS);
  const [activeUser, setActiveUser] = useState('SeriousDaniel');
  const [savedNotice, setSavedNotice] = useState(false);
  const [soundOn, setSoundOn] = useState(true);

  useEffect(() => {
    setSettings(loadCoachSettings());
    setSoundOn(isSoundEnabled());
    const saved = loadSavedUsername();
    if (saved) setActiveUser(saved);

    const openHandler = () => {
      setSettings(loadCoachSettings());
      setModalOpen(true);
    };
    const userHandler = () => {
      const u = loadSavedUsername();
      if (u) setActiveUser(u);
    };
    window.addEventListener('open-coach-settings', openHandler);
    window.addEventListener('active-user-updated', userHandler);
    return () => {
      window.removeEventListener('open-coach-settings', openHandler);
      window.removeEventListener('active-user-updated', userHandler);
    };
  }, []);

  const hasKey = settings.apiKey.trim().length > 0;

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    saveCoachSettings(settings);
    setSavedNotice(true);
    setTimeout(() => {
      setSavedNotice(false);
      setModalOpen(false);
    }, 600);
  }

  return (
    <>
      {/* Desktop Chess.com Fixed Left Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[166px] flex-col justify-between bg-[#262522] border-r border-[#1f1e1b] select-none md:flex">
        <div>
          {/* Chess.com-style Green Pawn Brand Logo */}
          <Link
            href="/"
            className="flex items-center gap-1.5 px-3.5 pt-4 pb-3.5 transition hover:opacity-90"
          >
            <svg viewBox="0 0 28 32" className="h-7 w-6 shrink-0">
              <circle cx="14" cy="8" r="5" fill="#81b64c" />
              <path
                d="M8.5 14.5 C8.5 13, 11 12.2, 14 12.2 C17 12.2, 19.5 13, 19.5 14.5 C19.5 15.5, 18.5 16.2, 17 16.6 L19.2 23.5 C21 24.3, 22.5 25.8, 22.5 28 L5.5 28 C5.5 25.8, 7 24.3, 8.8 23.5 L11 16.6 C9.5 16.2, 8.5 15.5, 8.5 14.5 Z"
                fill="#81b64c"
              />
            </svg>
            <span className="text-[19px] font-black tracking-tight text-white">
              Chess<span className="text-[#81b64c]">DB</span>
            </span>
          </Link>

          {/* Main Navigation */}
          <nav className="mt-1 space-y-0.5 px-2">
            {SIDEBAR_ITEMS.map(({ href, label, icon: Icon, iconColor }) => {
              const active = href === '/' ? pathname === '/' : pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`flex items-center gap-3 rounded-md px-2.5 py-2.5 text-[14px] font-bold transition ${
                    active
                      ? 'bg-[#312f2c] text-white'
                      : 'text-[#d6d5d1] hover:bg-[#312f2c]/70 hover:text-white'
                  }`}
                >
                  <Icon className="h-5 w-5 shrink-0" style={{ color: iconColor }} />
                  <span className="truncate">{label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Highlighted Repertoire Badge (like "Year in Chess" pill in Chess.com sidebar!) */}
          <div className="mt-3 px-2">
            <Link
              href="/repertoire"
              className={`flex items-center gap-2.5 rounded-md bg-gradient-to-r from-[#2c4430] to-[#263829] px-2.5 py-2 text-[13px] font-bold text-white transition hover:brightness-110 ${
                pathname.startsWith('/repertoire')
                  ? 'ring-2 ring-[#81b64c]'
                  : 'ring-1 ring-[#81b64c]/35'
              }`}
            >
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-[#81b64c] text-[10px] font-black text-white">
                KI
              </span>
              <span className="truncate">KID / KIA Lab</span>
            </Link>
          </div>
        </div>

        {/* Bottom Section — exact Chess.com sidebar footer */}
        <div className="space-y-2 border-t border-[#32302c] p-2.5">
          <Link
            href="/openings"
            className="flex items-center gap-2.5 rounded-md px-2 py-1.5 text-[13px] font-semibold text-[#9d9b98] transition hover:bg-[#312f2c] hover:text-white"
          >
            <Search className="h-4 w-4" />
            <span>Search ECO</span>
          </Link>

          <Link
            href="/"
            className="flex items-center gap-2.5 rounded-md px-2 py-1.5 text-[13px] font-bold text-white transition hover:bg-[#312f2c]"
          >
            <PawnAvatar size={22} />
            <span className="truncate capitalize">{activeUser}</span>
          </Link>

          <div className="flex items-center justify-between px-1.5 pt-1 text-[#9d9b98]">
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event('trigger-autosync-now'))}
              title="Auto-Sync activo · Clic para sincronizar ahora"
              className="relative rounded p-1.5 hover:bg-[#312f2c] hover:text-white"
            >
              <RefreshCw className="h-4 w-4 text-[#81b64c]" />
              <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-[#81b64c]" />
            </button>
            <button
              type="button"
              onClick={() => {
                const next = !soundOn;
                setSoundOn(next);
                setSoundEnabled(next);
              }}
              title={soundOn ? 'Sonidos ON' : 'Sonidos OFF'}
              className="rounded p-1.5 hover:bg-[#312f2c] hover:text-white"
            >
              {soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4 text-[#ca3431]" />}
            </button>
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              title={hasKey ? `Coach IA activo (${settings.provider})` : 'Configurar API Key Coach IA'}
              className="relative rounded p-1.5 hover:bg-[#312f2c] hover:text-white"
            >
              <KeyRound className={`h-4 w-4 ${hasKey ? 'text-[#81b64c]' : 'text-[#e58f2a]'}`} />
              <span
                className={`absolute right-1 top-1 h-1.5 w-1.5 rounded-full ${
                  hasKey ? 'bg-[#81b64c]' : 'bg-[#e58f2a]'
                }`}
              />
            </button>
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              title="Configuración"
              className="rounded p-1.5 hover:bg-[#312f2c] hover:text-white"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Bottom/Top Bar */}
      <header className="sticky top-0 z-40 flex items-center justify-between border-b border-[#1f1e1b] bg-[#262522] px-3 py-2 md:hidden">
        <Link href="/" className="flex items-center gap-1.5 font-black text-white">
          <span className="text-[#81b64c]">♟</span> Chess<span className="text-[#81b64c]">DB</span>
        </Link>
        <nav className="flex items-center gap-1">
          {SIDEBAR_ITEMS.map(({ href, label, icon: Icon, iconColor }) => {
            const active = href === '/' ? pathname === '/' : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={`rounded-md p-2 ${active ? 'bg-[#363430]' : ''}`}
                title={label}
              >
                <Icon className="h-4 w-4" style={{ color: iconColor }} />
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="rounded-md p-2 text-[#e58f2a]"
            title="API Key"
          >
            <KeyRound className={`h-4 w-4 ${hasKey ? 'text-[#81b64c]' : 'text-[#e58f2a]'}`} />
          </button>
        </nav>
      </header>

      {/* AI Coach API Key Settings Modal (Chess.com Dark Style) */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-[#3d3b37] bg-[#262522] p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="h-5 w-5 text-[#81b64c]" />
                <h2 className="text-base font-bold text-white">Coach IA — API Key</h2>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded p-1 text-[#9d9b98] hover:bg-[#383633] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mb-4 text-xs leading-relaxed text-[#b3b1ad]">
              Tu API key se guarda únicamente en tu navegador (<code className="text-white">localStorage</code>) y alimenta las explicaciones del Coach en Game Review, Puzzles y Play Coach. Stockfish 19 funciona 100% gratis sin API key.
            </p>

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-bold text-[#d6d5d1]">Proveedor</label>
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
                      className={`rounded-md px-3 py-2 text-xs font-bold transition ${
                        settings.provider === p
                          ? 'bg-[#81b64c] text-white'
                          : 'bg-[#312f2c] text-[#b3b1ad] hover:bg-[#3c3a37] hover:text-white'
                      }`}
                    >
                      {PROVIDER_MODELS[p].label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-[#d6d5d1]">Modelo</label>
                <select
                  value={settings.model}
                  onChange={(e) => setSettings((prev) => ({ ...prev, model: e.target.value }))}
                  className="w-full rounded-md border border-[#3d3b37] bg-[#1e1d1a] px-3 py-2 text-sm text-white focus:border-[#81b64c] focus:outline-none"
                >
                  {PROVIDER_MODELS[settings.provider].models.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-[#d6d5d1]">API Key</label>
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
                  className="w-full rounded-md border border-[#3d3b37] bg-[#1e1d1a] px-3 py-2 text-sm text-white placeholder:text-[#73716e] focus:border-[#81b64c] focus:outline-none"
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
                  className="text-xs font-semibold text-[#9d9b98] hover:text-[#ca3431]"
                >
                  Limpiar key
                </button>
                <button
                  type="submit"
                  className="btn-chess-green flex items-center gap-1.5 rounded-md px-4 py-2 text-xs"
                >
                  {savedNotice ? (
                    <>
                      <CheckCircle2 className="h-4 w-4" /> Guardado
                    </>
                  ) : (
                    'Guardar'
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

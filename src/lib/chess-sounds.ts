'use client';

const SOUND_KEY = 'chessdb_sound_enabled_v1';
const VOICE_KEY = 'chessdb_levy_voice_v1';

export type ChessSoundType = 'move' | 'capture' | 'check' | 'castle' | 'success' | 'error';

const SOUND_URLS: Record<string, string> = {
  move: '/sounds/Move.mp3',
  capture: '/sounds/Capture.mp3',
  notify: '/sounds/GenericNotify.mp3',
  success: '/sounds/Confirmation.mp3',
  error: '/sounds/Error.mp3',
};

const audioPool: Record<string, HTMLAudioElement> = {};

function getPreloaded(key: keyof typeof SOUND_URLS): HTMLAudioElement | null {
  if (typeof window === 'undefined') return null;
  if (!audioPool[key]) {
    const a = new Audio(SOUND_URLS[key]);
    a.preload = 'auto';
    audioPool[key] = a;
  }
  return audioPool[key];
}

function playUrl(key: keyof typeof SOUND_URLS, volume = 0.85) {
  const base = getPreloaded(key);
  if (!base) return;
  try {
    const clone = base.cloneNode(true) as HTMLAudioElement;
    clone.volume = volume;
    void clone.play().catch(() => {});
  } catch {
    // ignore autoplay restriction before first interaction
  }
}

export function isSoundEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  return localStorage.getItem(SOUND_KEY) !== 'false';
}

export function setSoundEnabled(enabled: boolean) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(SOUND_KEY, enabled ? 'true' : 'false');
  window.dispatchEvent(new Event('chess-sound-updated'));
}

export function isLevyVoiceEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  return localStorage.getItem(VOICE_KEY) === 'true';
}

export function setLevyVoiceEnabled(enabled: boolean) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(VOICE_KEY, enabled ? 'true' : 'false');
  if (!enabled && typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
  window.dispatchEvent(new Event('levy-voice-updated'));
}

export function playChessSound(type: ChessSoundType) {
  if (!isSoundEnabled()) return;

  if (type === 'move') {
    playUrl('move', 0.9);
  } else if (type === 'capture') {
    playUrl('capture', 0.95);
  } else if (type === 'castle') {
    playUrl('move', 0.85);
    setTimeout(() => playUrl('move', 0.9), 95);
  } else if (type === 'check') {
    playUrl('capture', 0.7);
    setTimeout(() => playUrl('notify', 0.75), 35);
  } else if (type === 'success') {
    playUrl('success', 0.85);
  } else if (type === 'error') {
    playUrl('error', 0.85);
  }
}

export function playSoundForMove(move: { san?: string; captured?: string } | null | undefined) {
  if (!move?.san) {
    playChessSound('move');
    return;
  }
  if (move.san.includes('+') || move.san.includes('#')) {
    playChessSound('check');
  } else if (move.san.startsWith('O-O')) {
    playChessSound('castle');
  } else if (move.captured || move.san.includes('x')) {
    playChessSound('capture');
  } else {
    playChessSound('move');
  }
}

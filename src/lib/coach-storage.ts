'use client';

import type { CoachSettings } from './types';

const COACH_STORAGE_KEY = 'chess_coach_ai_settings_v1';
const USER_STORAGE_KEY = 'chess_coach_active_user_v1';

export const DEFAULT_COACH_SETTINGS: CoachSettings = {
  provider: 'gemini',
  apiKey: '',
  model: 'gemini-2.5-flash',
};

export const PROVIDER_MODELS: Record<CoachSettings['provider'], { label: string; models: string[] }> = {
  gemini: {
    label: 'Google Gemini',
    models: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'],
  },
  openai: {
    label: 'OpenAI',
    models: ['gpt-4o-mini', 'gpt-4o', 'o4-mini'],
  },
  anthropic: {
    label: 'Anthropic Claude',
    models: ['claude-sonnet-4-20250514', 'claude-3-5-haiku-latest'],
  },
};

export function loadCoachSettings(): CoachSettings {
  if (typeof window === 'undefined') return DEFAULT_COACH_SETTINGS;
  try {
    const raw = localStorage.getItem(COACH_STORAGE_KEY);
    if (!raw) return DEFAULT_COACH_SETTINGS;
    const parsed = JSON.parse(raw);
    return {
      provider: parsed.provider || 'gemini',
      apiKey: parsed.apiKey || '',
      model: parsed.model || PROVIDER_MODELS[parsed.provider as CoachSettings['provider'] || 'gemini'].models[0],
    };
  } catch {
    return DEFAULT_COACH_SETTINGS;
  }
}

export function saveCoachSettings(settings: CoachSettings) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(COACH_STORAGE_KEY, JSON.stringify(settings));
  window.dispatchEvent(new Event('coach-settings-updated'));
}

export function loadSavedUsername(): string {
  if (typeof window === 'undefined') return '';
  return localStorage.getItem(USER_STORAGE_KEY) || '';
}

export function saveActiveUsername(username: string) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(USER_STORAGE_KEY, username.trim().toLowerCase());
  window.dispatchEvent(new Event('active-user-updated'));
}

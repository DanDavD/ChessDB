'use client';

import type { MoveClassification } from './types';
import { isLevyVoiceEnabled } from './chess-sounds';

const LEVY_LINES: Record<string, string[]> = {
  greeting: [
    "I'm just a chill guy who can improve your chess game. Let's get to work!",
    "Alright, lock in! Show me clean opening play and let's climb that Elo.",
    "Time to cook. Develop your pieces, watch for tactics, and don't rush!",
  ],
  book: [
    'Right out of theory — super clean stuff.',
    'Textbook opening move. Keep building your setup!',
    'Classic! You actually know your lines.',
  ],
  best: [
    "BOOM! That's the best move on the board.",
    "Okay, I see you! That's top-engine accuracy.",
    "Huge move! You're keeping maximum pressure on.",
    "Chef's kiss. Literally the best continuation here.",
  ],
  excellent: [
    "Okay, your pieces are developing nicely! I'm impressed.",
    'Super solid move — no complaints from me.',
    'Clean, active chess. Keep that momentum going!',
  ],
  good: [
    'Totally playable. Keep developing and watch the center.',
    'Solid stuff — stay sharp for tactical chances!',
    'Good practical move. Stay focused on your plan.',
  ],
  inaccuracy: [
    'Not terrible, not great. You had something a little sharper here.',
    'Playable, though you let a bit of advantage slip away.',
    'A little passive — look for more active squares for your pieces!',
  ],
  mistake: [
    "Whoa, hold on! That's a mistake — check what your opponent is threatening.",
    "Careful! You just gave away some real initiative there.",
    "Ooh, that's a little sketchy. Take a second and check the green arrow!",
  ],
  blunder: [
    "Huge opportunity missed! Don't blunder it, take your time!",
    'Danger levels! That drops serious material — rewind and fix it.',
    'Wait a second... check your pieces! Look at the green arrow instead.',
  ],
  opportunity: [
    "Huge opportunity here! Don't blunder it, take your time!",
    'Your opponent just slipped — punish them!',
  ],
  hint: [
    'Here is a little nudge — look closely at the green arrow.',
    'Check out this idea — it keeps all your pieces active.',
  ],
  solved: [
    "Let's go!! Clean execution — that's how you climb Elo.",
    'You cooked that position. Ready for the next one?',
    'Huge! That is exactly the pattern you want in your games.',
  ],
  takeback: [
    'No worries, fresh look. Find a stronger continuation!',
    'Running it back — take your time and spot the best idea.',
  ],
  gameOverWin: [
    "GGs! That's a clean win — you outplayed them!",
    'Checkmate! Coach Levy approves.',
  ],
  gameOverDraw: [
    'Dead even — solid fight to a draw.',
  ],
};

function pick(list: string[]): string {
  return list[Math.floor(Math.random() * list.length)];
}

export function getLevyLine(category: keyof typeof LEVY_LINES | MoveClassification): string {
  const list = LEVY_LINES[category] || LEVY_LINES.good;
  return pick(list);
}

/**
 * Optional browser speech synthesis for Coach Levy voicelines (toggleable via speaker icon).
 */
export function speakLevy(text: string) {
  if (typeof window === 'undefined' || !isLevyVoiceEnabled()) return;
  if (!('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'en-US';
    utter.rate = 1.06;
    utter.pitch = 1.02;
    const voices = window.speechSynthesis.getVoices();
    const preferred =
      voices.find((v) => v.lang.startsWith('en-US') && /Alex|Daniel|Samantha|Google US English/i.test(v.name)) ||
      voices.find((v) => v.lang.startsWith('en'));
    if (preferred) utter.voice = preferred;
    window.speechSynthesis.speak(utter);
  } catch {
    // ignore speech errors
  }
}

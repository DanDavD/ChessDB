import { NextRequest, NextResponse } from 'next/server';
import { rebuildAndGetCoachMemory } from '@/lib/player-memory';
import { ensureSchema } from '@/lib/db';
import {
  STANDARD_START_FEN,
  insertCoachChatMessage,
  validateFen,
  validateRawAiDemos,
  validateWhatIfLine,
  type CoachArrow,
  type CoachDemoStep,
  type ValidatedWhatIfLine,
  type VerifiedCoachDemo,
  type WhatIfLineContext,
} from '@/lib/coach-chat';

export type { CoachArrow, CoachDemoStep, VerifiedCoachDemo, WhatIfLineContext };

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface CoachContext {
  username?: string;
  openingName?: string;
  structureTag?: string;
  userColor?: 'white' | 'black' | string;
  moveNumber?: number | string;
  phase?: string;
  fen?: string;
  opponentPrevSan?: string | null;
  playedSan?: string | null;
  classification?: string;
  cpLoss?: number | string;
  bestMoveSan?: string | null;
  pvSan?: string[] | string;
  evalBeforeFormatted?: string;
  evalAfterFormatted?: string;
  fullGameSummary?: string;
  whatIfLine?: WhatIfLineContext | null;
  [key: string]: unknown;
}

interface CoachRequestBody {
  provider?: 'gemini' | 'openai' | 'anthropic';
  apiKey?: string;
  model?: string;
  mode?: 'position' | 'study_plan' | 'interactive_chat';
  question?: string;
  messages?: ChatMessage[];
  username?: string;
  threadKey?: string;
  context?: CoachContext;
}

interface GeminiResponsePayload {
  error?: { message?: string };
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
}

interface OpenAIResponsePayload {
  error?: { message?: string };
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
}

interface AnthropicResponsePayload {
  error?: { message?: string };
  content?: Array<{
    text?: string;
  }>;
}

const MAX_PRIOR_MESSAGES = 20;
const MAX_OUTPUT_TOKENS = 1800;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function buildInteractiveSystemPrompt(memorySummary?: string): string {
  return `You are Coach Levy (Chess.com / GothamChess style): an energetic, crystal-clear chess coach helping a club player (800-1500 Elo) who learns VISUALLY on a chessboard rather than reading walls of notation.

${memorySummary ? `PLAYER MEMORY (remember these patterns):\n${memorySummary}\n` : ''}
CRITICAL CAPABILITY - YOU CONTROL THE CHESSBOARD!
When answering ANY question about a position, a line, a "what if..." ("what if Bxf4?"), a student's hypothetical exploration line, or a counter-example ("when should I NOT put my knight on h5?"), you MUST return a single valid JSON object (no markdown fences outside it) with this exact shape:
{
  "reply": "Short, clear explanation (2-4 punchy sentences or bullets). Match the language the user writes in (English by default, or Spanish if the user asks in Spanish!). Never dump long text notation walls - put moves into 'demos' so the user can WATCH them on the board!",
  "demos": [
    {
      "title": "Short visual label (e.g. 'Why Nh5 -> Nf4 crushes' or 'When NOT to play Nh5')",
      "kind": "plan" | "warning" | "variation",
      "startFen": "Optional legal FEN. Omit or leave empty string to start from the current game position, OR set to the student's what-if resulting FEN to continue/refute their hypothetical line, OR set to a clean legal counter-example FEN when showing when NOT to play an idea.",
      "moves": ["Nh5", "h3", "Nf4", "Bxf4", "exf4"],
      "stepNotes": [
        "1-sentence note for move 1 explaining the visual idea",
        "1-sentence note for move 2...",
        "..."
      ],
      "arrows": [
        { "startSquare": "g7", "endSquare": "b2", "color": "green" }
      ]
    }
  ]
}

STRICT RULES FOR DEMOS:
1. Every move in "moves" MUST be 100% legal standard algebraic notation (SAN like "Nh5", "Bxf4", "exf4", "O-O") starting from startFen (or the current FEN before the user's move if startFen is omitted).
2. Always include 1 to 2 demos whenever the user asks "why", "what if", explores a hypothetical line, or asks "when NOT to do X":
   - If the user asks about the current move / "what if opponent takes", start from the exact current position (omit startFen) and show 3-6 moves step-by-step with arrows!
   - If the user has an active hypothetical "What-If" line on the board, evaluate their line directly using the Stockfish-verified evaluation and best reply provided in the prompt. You may branch demos from the what-if resulting FEN (to show the continuation or refutation) OR from the main game position FEN (to contrast with the optimal plan).
   - If the user asks "when should I NOT do this?" (counter-example), provide a clean, legal counter-example "startFen" (for example, a standard KID position where White's Be2 + g4 or Bxh5 traps/wins the knight on h5!) and show 2-4 moves proving WHY it fails there!
3. Allowed arrow colors: "green" (good plan/laser), "red" (threat/blunder), "orange" (pin/warning), "blue" (knight route/maneuver).
4. Keep "reply" concise and super human - the board demo does the heavy visual lifting!`;
}

function buildTextSystemPrompt(memorySummary?: string): string {
  return `You are Coach Levy (Chess.com / GothamChess style): an energetic, chill, super-clear chess coach helping club players (800-1800 Elo) improve their King's Indian Defense (KID), Pirc, and King's Indian Attack (KIA).

${memorySummary ? `PLAYER MEMORY (remember these patterns & adapt to them):\n${memorySummary}\n` : ''}
Style rules:
- Match the user's language (English by default, Spanish if they ask in Spanish).
- NEVER invent illegal moves; strictly use the exact FEN, opponent move, played move, and Stockfish PV line from the prompt.
- Keep responses concise (3-4 short bullets).`;
}

function parseJsonFromModelText(raw: string): { reply: string; demos: unknown[] } {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  const tryExtract = (text: string): { reply: string; demos: unknown[] } | null => {
    try {
      const parsed: unknown = JSON.parse(text);
      if (isRecord(parsed) && typeof parsed.reply === 'string') {
        return {
          reply: parsed.reply,
          demos: Array.isArray(parsed.demos) ? parsed.demos : [],
        };
      }
    } catch {
      return null;
    }
    return null;
  };

  const direct = tryExtract(candidate);
  if (direct) return direct;

  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start !== -1 && end > start) {
    const sliced = tryExtract(candidate.slice(start, end + 1));
    if (sliced) return sliced;
  }

  return { reply: raw, demos: [] };
}

function buildContextHeader(
  c: CoachContext,
  verifiedFen: string,
  validatedWhatIf: ValidatedWhatIfLine | null
): string {
  const lines: string[] = [
    'CURRENT GAME POSITION CONTEXT:',
    `- Opening / System: ${c.openingName || 'Unknown'} (${c.structureTag || 'N/A'})`,
    `- Student color: ${c.userColor === 'white' ? 'White' : 'Black'} | Move #${c.moveNumber || '?'} | Phase: ${c.phase || 'N/A'}`,
    `- FEN before student's move (default demo startFen): ${verifiedFen}`,
    `- Opponent's previous move: ${c.opponentPrevSan || 'Start'}`,
    `- Student played: ${c.playedSan || 'N/A'} (Classification: ${c.classification || 'N/A'}, loss: ${c.cpLoss ?? '?'} cp)`,
    `- Stockfish best move: ${c.bestMoveSan || 'N/A'}`,
    `- Stockfish main line (PV): ${Array.isArray(c.pvSan) ? c.pvSan.join(' ') : c.pvSan || 'N/A'}`,
    `- Eval before -> after: ${c.evalBeforeFormatted || '?'} -> ${c.evalAfterFormatted || '?'}`,
  ];

  if (typeof c.fullGameSummary === 'string' && c.fullGameSummary.trim()) {
    lines.push('');
    lines.push('FULL GAME SUMMARY (PGN & CRITICAL MOMENTS):');
    lines.push(c.fullGameSummary.trim());
  }

  if (validatedWhatIf && validatedWhatIf.movesSan.length > 0) {
    lines.push('');
    lines.push('ACTIVE STUDENT HYPOTHETICAL "WHAT-IF" LINE ON THE BOARD:');
    lines.push(`- Branch start FEN: ${validatedWhatIf.startFen}`);
    lines.push(`- Student hypothetical moves (SAN): ${validatedWhatIf.movesSan.join(' ')}`);
    lines.push(`- Resulting FEN after student's line: ${validatedWhatIf.currentFen}`);
    lines.push(
      `- Stockfish-verified evaluation after student's line: ${validatedWhatIf.sfEvalFormatted}`
    );
    lines.push(
      `- Stockfish best reply from resulting FEN: ${validatedWhatIf.sfBestReplySan || 'N/A'}`
    );
    lines.push(
      `- Stockfish continuation (PV): ${validatedWhatIf.sfPvSan.length > 0 ? validatedWhatIf.sfPvSan.join(' ') : 'N/A'}`
    );
    lines.push(
      `- COACHING DIRECTIVE: Evaluate the student's hypothetical line directly using the Stockfish-verified evaluation and best reply above. Demos may branch from ${validatedWhatIf.currentFen} (to show the continuation or punishment) or from ${verifiedFen} (to compare with the best plan).`
    );
  }

  return lines.join('\n');
}

function normalizeChatMessages(rawMessages: ChatMessage[]): ChatMessage[] {
  const cleaned = rawMessages
    .filter(
      (m): m is ChatMessage =>
        (m.role === 'user' || m.role === 'assistant') &&
        typeof m.content === 'string' &&
        m.content.trim().length > 0
    )
    .map((m) => ({ role: m.role, content: m.content.trim() }));

  // Ensure first turn is from user (required by Gemini and Anthropic APIs)
  while (cleaned.length > 0 && cleaned[0].role !== 'user') {
    cleaned.shift();
  }

  // Merge consecutive identical-role turns to maintain strict alternation
  const merged: ChatMessage[] = [];
  for (const msg of cleaned) {
    const prev = merged[merged.length - 1];
    if (prev && prev.role === msg.role) {
      prev.content = `${prev.content}\n\n${msg.content}`;
    } else {
      merged.push({ ...msg });
    }
  }
  return merged;
}

async function callGemini(
  apiKey: string,
  model: string,
  systemPrompt: string,
  messages: ChatMessage[],
  jsonMode: boolean
): Promise<string> {
  const m = model || 'gemini-2.5-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: messages.map((msg) => ({
        role: msg.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: msg.content }],
      })),
      generationConfig: {
        temperature: 0.35,
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
      },
    }),
  });
  const data = (await res.json()) as GeminiResponsePayload;
  if (!res.ok) {
    throw new Error(data?.error?.message || `Gemini API error (${res.status})`);
  }
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('Gemini returned empty response.');
  return text;
}

async function callOpenAI(
  apiKey: string,
  model: string,
  systemPrompt: string,
  messages: ChatMessage[],
  jsonMode: boolean
): Promise<string> {
  const m = model || 'gpt-4o-mini';
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: m,
      temperature: 0.35,
      max_tokens: MAX_OUTPUT_TOKENS,
      ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
      messages: [
        { role: 'system', content: systemPrompt },
        ...messages.map((msg) => ({ role: msg.role, content: msg.content })),
      ],
    }),
  });
  const data = (await res.json()) as OpenAIResponsePayload;
  if (!res.ok) {
    throw new Error(data?.error?.message || `OpenAI API error (${res.status})`);
  }
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new Error('OpenAI returned empty response.');
  return text;
}

async function callAnthropic(
  apiKey: string,
  model: string,
  systemPrompt: string,
  messages: ChatMessage[]
): Promise<string> {
  const m = model || 'claude-sonnet-4-20250514';
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: m,
      max_tokens: MAX_OUTPUT_TOKENS,
      system: systemPrompt,
      messages: messages.map((msg) => ({ role: msg.role, content: msg.content })),
    }),
  });
  const data = (await res.json()) as AnthropicResponsePayload;
  if (!res.ok) {
    throw new Error(data?.error?.message || `Anthropic API error (${res.status})`);
  }
  const text = data?.content?.[0]?.text;
  if (!text) throw new Error('Anthropic returned empty response.');
  return text;
}

export async function POST(req: NextRequest) {
  try {
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json(
        { error: 'Invalid JSON request body.' },
        { status: 400 }
      );
    }

    if (!isRecord(rawBody)) {
      return NextResponse.json(
        { error: 'Request body must be a JSON object.' },
        { status: 400 }
      );
    }

    const body = rawBody as CoachRequestBody;
    const provider = body.provider || 'gemini';

    if (provider !== 'gemini' && provider !== 'openai' && provider !== 'anthropic') {
      return NextResponse.json({ error: 'Unsupported provider' }, { status: 400 });
    }

    const envKey =
      provider === 'gemini'
        ? process.env.GEMINI_API_KEY
        : provider === 'openai'
          ? process.env.OPENAI_API_KEY
          : process.env.ANTHROPIC_API_KEY;

    const apiKey = (body.apiKey || envKey || '').trim();
    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            'Add your API Key in the sidebar key icon (supports Gemini, OpenAI, or Anthropic) to unlock interactive Coach Levy chat & board demos.',
        },
        { status: 400 }
      );
    }

    const context: CoachContext = isRecord(body.context) ? body.context : {};
    const verifiedContextFen = validateFen(context.fen) ?? STANDARD_START_FEN;
    const validatedWhatIf = validateWhatIfLine(context.whatIfLine);
    const hasActiveWhatIf =
      validatedWhatIf !== null && validatedWhatIf.movesSan.length > 0;

    // Automatically pull live player memory so Coach Levy remembers weaknesses & progress
    let memorySummary = '';
    let resolvedUsername = String(body.username || context.username || '')
      .trim()
      .toLowerCase();
    try {
      if (!resolvedUsername) {
        const db = await ensureSchema();
        const pRes = await db.execute(
          'SELECT username FROM players ORDER BY last_synced_at DESC LIMIT 1'
        );
        resolvedUsername = pRes.rows[0]?.username
          ? String(pRes.rows[0].username).trim().toLowerCase()
          : '';
      }
      if (resolvedUsername) {
        const mem = await rebuildAndGetCoachMemory(resolvedUsername);
        memorySummary = mem.summaryText;
      }
    } catch {
      // non-fatal
    }

    const isInteractive = body.mode === 'interactive_chat';
    const systemPrompt = isInteractive
      ? buildInteractiveSystemPrompt(memorySummary)
      : buildTextSystemPrompt(memorySummary);

    let messages: ChatMessage[] = [];
    let latestUserText = '';

    if (isInteractive) {
      const ctxMsg = buildContextHeader(
        context,
        verifiedContextFen,
        hasActiveWhatIf ? validatedWhatIf : null
      );
      const rawPrior = Array.isArray(body.messages)
        ? body.messages.slice(-MAX_PRIOR_MESSAGES)
        : [];
      const sanitizedPrior = rawPrior.filter(
        (m): m is ChatMessage =>
          isRecord(m) &&
          (m.role === 'user' || m.role === 'assistant') &&
          typeof m.content === 'string' &&
          m.content.trim().length > 0
      );

      latestUserText =
        body.question?.trim() ||
        'Explain this move visually and show me the best plan step by step on the board!';

      // Avoid duplicating latestUserText if client already appended it to messages
      const lastPrior = sanitizedPrior[sanitizedPrior.length - 1];
      if (
        lastPrior &&
        lastPrior.role === 'user' &&
        lastPrior.content.trim() === latestUserText
      ) {
        sanitizedPrior.pop();
      }

      messages = normalizeChatMessages([
        ...sanitizedPrior,
        { role: 'user', content: `${ctxMsg}\n\nStudent question: ${latestUserText}` },
      ]);
    } else if (body.mode === 'study_plan') {
      latestUserText = body.question?.trim() || 'Generate weekly study plan.';
      messages = [
        {
          role: 'user',
          content: `Review my Chess.com stats and give me a punchy weekly study plan.\n\nStats:\n${JSON.stringify(context, null, 2)}\n${body.question ? `Extra question: ${body.question}` : ''}`,
        },
      ];
    } else {
      latestUserText =
        body.question?.trim() || 'Explain this move and the best plan concisely.';
      const ctxMsg = buildContextHeader(
        context,
        verifiedContextFen,
        hasActiveWhatIf ? validatedWhatIf : null
      );
      messages = [
        {
          role: 'user',
          content: `${ctxMsg}\n\n${latestUserText}`,
        },
      ];
    }

    let rawReply = '';
    if (provider === 'gemini') {
      rawReply = await callGemini(
        apiKey,
        body.model || 'gemini-2.5-flash',
        systemPrompt,
        messages,
        isInteractive
      );
    } else if (provider === 'openai') {
      rawReply = await callOpenAI(
        apiKey,
        body.model || 'gpt-4o-mini',
        systemPrompt,
        messages,
        isInteractive
      );
    } else {
      rawReply = await callAnthropic(
        apiKey,
        body.model || 'claude-sonnet-4-20250514',
        systemPrompt,
        messages
      );
    }

    let finalReply = rawReply;
    let demos: VerifiedCoachDemo[] = [];

    if (isInteractive) {
      const parsed = parseJsonFromModelText(rawReply);
      finalReply = parsed.reply;
      const defaultOrient = context.userColor === 'black' ? 'black' : 'white';
      demos = validateRawAiDemos(
        parsed.demos,
        verifiedContextFen,
        defaultOrient,
        hasActiveWhatIf ? validatedWhatIf.currentFen : null
      );
    }

    // Optional non-fatal persistence when threadKey is passed
    const threadKey =
      typeof body.threadKey === 'string' ? body.threadKey.trim() : '';
    if (threadKey) {
      try {
        const now = Math.floor(Date.now() / 1000);
        const persistUsername = resolvedUsername || 'default';
        const fenSnapshot = hasActiveWhatIf
          ? validatedWhatIf.currentFen
          : validateFen(context.fen);
        const whatIfLineText = hasActiveWhatIf
          ? validatedWhatIf.movesSan.join(' ')
          : null;

        if (latestUserText) {
          await insertCoachChatMessage({
            threadKey,
            username: persistUsername,
            role: 'user',
            content: latestUserText,
            demos: [],
            fenSnapshot,
            whatIfLine: whatIfLineText,
            createdAt: now,
          });
        }

        if (finalReply.trim()) {
          await insertCoachChatMessage({
            threadKey,
            username: persistUsername,
            role: 'assistant',
            content: finalReply,
            demos,
            fenSnapshot,
            whatIfLine: whatIfLineText,
            createdAt: now,
          });
        }
      } catch (persistErr) {
        console.error('Non-fatal coach chat persistence error:', persistErr);
      }
    }

    return NextResponse.json({
      ok: true,
      reply: finalReply,
      demos,
    });
  } catch (err) {
    console.error('POST /api/coach error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Error contacting Coach Levy AI' },
      { status: 500 }
    );
  }
}

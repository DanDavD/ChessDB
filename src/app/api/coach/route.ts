import { NextRequest, NextResponse } from 'next/server';

interface CoachRequestBody {
  provider: 'gemini' | 'openai' | 'anthropic';
  apiKey?: string;
  model?: string;
  mode: 'position' | 'study_plan';
  question?: string;
  context: Record<string, unknown>;
}

function buildSystemPrompt(): string {
  return `Eres un entrenador personal de ajedrez (nivel Gran Maestro y pedagogo) especializado en jugadores de club (800-1800 Elo) que juegan sistemas basados en estructuras similares, especialmente King's Indian Defense (KID) / Pirc con negras y King's Indian Attack (KIA) / Réti con blancas.

Reglas de estilo:
- Responde SIEMPRE en español claro, directo y práctico.
- NO inventes jugadas ilegales; apóyate estrictamente en el FEN, la jugada del rival, la jugada realizada y la línea recomendada por Stockfish que recibes en el contexto.
- Usa formato estructurado breve (bullets y negritas) para que sea fácil de leer junto al tablero.
- Cuando la partida pertenezca a KID / Pirc / KIA / Réti, conecta la explicación con los planes temáticos típicos (rupturas e5/c5 o e4-e5, seguridad del rey en el fianchetto g2/g7, diagonales largas, ataques de flanco de rey vs juego en el centro).`;
}

function buildUserPrompt(body: CoachRequestBody): string {
  const c = body.context;
  if (body.mode === 'study_plan') {
    return `Analiza las estadísticas reales de mi cuenta de Chess.com y diseña un plan de entrenamiento concreto y accionable para esta semana.

Resumen de mis stats:
${JSON.stringify(c, null, 2)}

${body.question ? `Pregunta adicional del alumno: ${body.question}` : ''}

Incluye:
1. **Diagnóstico rápido** de mis fortalezas y mi mayor fuga de Elo (especialmente en KIA y KID/Pirc).
2. **Patrones peligrosos del rival** (qué jugadas rivales me están castigando más y qué regla mental debo aplicar antes de responder).
3. **3 ejercicios concretos** para hacer esta semana usando esta app.`;
  }

  return `Analiza esta posición real de una de mis partidas de Chess.com y ayúdame a entender el mejor movimiento:

- **Apertura / Estructura**: ${c.openingName || 'Desconocida'} (${c.structureTag || 'N/A'})
- **Mi color**: ${c.userColor === 'white' ? 'Blancas' : 'Negras'} | **Jugada #${c.moveNumber || '?'}** | **Fase**: ${c.phase || 'N/A'}
- **FEN antes de mi jugada**: \`${c.fen || ''}\`
- **Última jugada del rival**: ${c.opponentPrevSan || 'Inicio'}
- **Mi jugada**: ${c.playedSan || 'N/A'} (Clasificación: ${c.classification || 'N/A'}, pérdida: ${c.cpLoss ?? '?'} cp)
- **Mejor jugada según Stockfish**: ${c.bestMoveSan || 'N/A'}
- **Línea principal (PV)**: ${Array.isArray(c.pvSan) ? c.pvSan.join(' ') : c.pvSan || 'N/A'}
- **Evaluación antes -> después**: ${c.evalBeforeFormatted || '?'} -> ${c.evalAfterFormatted || '?'}

${body.question ? `**Pregunta específica del alumno**: ${body.question}` : ''}

Explícame en máximo 4 secciones breves:
1. **Qué buscaba el rival** con ${c.opponentPrevSan || 'su jugada anterior'}.
2. **El problema con ${c.playedSan || 'mi jugada'}** (táctica o estratégicamente).
3. **Por qué ${c.bestMoveSan || 'la recomendación de Stockfish'} es mejor** y cuál es el plan de la continuación.
4. **Regla rápida para recordar** la próxima vez que vea esta posición o amenaza en mi repertorio.`;
}

async function callGemini(apiKey: string, model: string, systemPrompt: string, userPrompt: string) {
  const m = model || 'gemini-2.5-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: { temperature: 0.4, maxOutputTokens: 1024 },
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.message || `Gemini API error (${res.status})`);
  }
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('Gemini no devolvió texto.');
  return text;
}

async function callOpenAI(apiKey: string, model: string, systemPrompt: string, userPrompt: string) {
  const m = model || 'gpt-4o-mini';
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: m,
      temperature: 0.4,
      max_tokens: 1024,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.message || `OpenAI API error (${res.status})`);
  }
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new Error('OpenAI no devolvió texto.');
  return text;
}

async function callAnthropic(
  apiKey: string,
  model: string,
  systemPrompt: string,
  userPrompt: string
) {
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
      max_tokens: 1024,
      system: systemPrompt,
      messages: [{ role: 'user', content: userPrompt }],
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.message || `Anthropic API error (${res.status})`);
  }
  const text = data?.content?.[0]?.text;
  if (!text) throw new Error('Anthropic no devolvió texto.');
  return text;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as CoachRequestBody;
    const provider = body.provider || 'gemini';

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
            'Configura tu API Key en el botón "Coach IA" de la barra superior (soporta Gemini, OpenAI o Anthropic).',
        },
        { status: 400 }
      );
    }

    const systemPrompt = buildSystemPrompt();
    const userPrompt = buildUserPrompt(body);

    let reply = '';
    if (provider === 'gemini') {
      reply = await callGemini(apiKey, body.model || 'gemini-2.5-flash', systemPrompt, userPrompt);
    } else if (provider === 'openai') {
      reply = await callOpenAI(apiKey, body.model || 'gpt-4o-mini', systemPrompt, userPrompt);
    } else if (provider === 'anthropic') {
      reply = await callAnthropic(
        apiKey,
        body.model || 'claude-sonnet-4-20250514',
        systemPrompt,
        userPrompt
      );
    } else {
      return NextResponse.json({ error: 'Proveedor no soportado' }, { status: 400 });
    }

    return NextResponse.json({ ok: true, reply });
  } catch (err) {
    console.error('POST /api/coach error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Error consultando al Coach IA' },
      { status: 500 }
    );
  }
}

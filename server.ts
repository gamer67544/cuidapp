import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const GEMINI_KEY = (process.env.GEMINI_API_KEY || '').trim();

// Shared Gemini client for general text tasks (gemini-helium — free tier)
const ai = new GoogleGenAI({
  apiKey: GEMINI_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Dedicated v1beta client for Gemini 3.8 TTS (gemini-3.8-flash-lite-tts — free tier)
const audioAi = new GoogleGenAI({
  apiKey: GEMINI_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const ALLOWED_VOICES = new Set(['Kore', 'Zephyr', 'Puck', 'Charon', 'Fenrir']);
const TTS_STREAM_MODELS = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'] as const;
// Track rate-limited or slow TTS models so we skip them in 0ms instead of hanging on SDK retries
const ttsCooldownUntil = new Map<string, number>();

// Fast in-memory cache for repeated short phrases (<20ms playback!)
const TTS_CACHE_MAX = 40;
const TTS_CACHE_TTL_MS = 10 * 60 * 1000;
const ttsAudioCache = new Map<string, { buf: Buffer; expiresAt: number }>();

function getCachedTts(key: string): Buffer | null {
  const hit = ttsAudioCache.get(key);
  if (!hit) return null;
  if (hit.expiresAt < Date.now()) {
    ttsAudioCache.delete(key);
    return null;
  }
  // Refresh LRU order
  ttsAudioCache.delete(key);
  ttsAudioCache.set(key, hit);
  return hit.buf;
}

function setCachedTts(key: string, buf: Buffer) {
  if (buf.length === 0 || buf.length > 1_200_000) return;
  if (ttsAudioCache.size >= TTS_CACHE_MAX) {
    const oldest = ttsAudioCache.keys().next().value;
    if (oldest) ttsAudioCache.delete(oldest);
  }
  ttsAudioCache.set(key, { buf, expiresAt: Date.now() + TTS_CACHE_TTL_MS });
}

function isRateLimitError(err: unknown): boolean {
  const raw = extractErrorDetails(err).toLowerCase();
  return raw.includes('429') || raw.includes('rate limit') || raw.includes('resource_exhausted') || raw.includes('quota');
}

function isTimeoutError(err: unknown): boolean {
  const raw = extractErrorDetails(err).toLowerCase();
  return raw.includes('march_timeout') || raw.includes('aborted') || raw.includes('timeout');
}

function markTtsCooldown(model: string, ms = 30 * 60 * 1000) {
  ttsCooldownUntil.set(model, Date.now() + ms);
}

function isTtsOnCooldown(model: string): boolean {
  return (ttsCooldownUntil.get(model) ?? 0) > Date.now();
}

function extractErrorDetails(err: unknown): string {
  if (!err || typeof err !== 'object') return String(err ?? '');
  const e = err as {
    message?: unknown;
    body?: unknown;
    rawBody?: unknown;
    cause?: { message?: unknown; body?: unknown; rawBody?: unknown };
  };
  return [e.message, e.body, e.rawBody, e.cause?.message, e.cause?.body, e.cause?.rawBody]
    .filter(Boolean)
    .map((v) => (typeof v === 'string' ? v : JSON.stringify(v)))
    .join(' ');
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = extractErrorDetails(err);
  const lower = raw.toLowerCase();

  if (lower.includes('march_timeout')) {
    return {
      status: 504,
      message: 'March-0.01 tardó demasiado en responder. Inténtalo de nuevo.',
    };
  }
  if (!GEMINI_KEY) {
    return {
      status: 503,
      message:
        'La clave GEMINI_API_KEY aún no está configurada en Settings > Secrets del servidor.',
    };
  }
  if (lower.includes('api_key_invalid') || lower.includes('api key not valid')) {
    return {
      status: 400,
      message:
        'La clave de March-0.01 no es válida (API_KEY_INVALID). Selecciónala o actualízala en Settings > Secrets.',
    };
  }
  if (lower.includes('permission_denied') || lower.includes('403')) {
    return {
      status: 403,
      message: 'Sin permisos para usar March-0.01. Verifica tu clave en Settings > Secrets.',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return {
      status: 429,
      message:
        'Se alcanzó el límite temporal gratuito de March-0.01. Espera unos segundos e inténtalo de nuevo.',
    };
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 404,
      message: 'El modelo March-0.01 no está disponible en este momento.',
    };
  }
  return {
    status: 500,
    message: 'No se pudo completar la solicitud con March-0.01. Inténtalo de nuevo.',
  };
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('MARCH_TIMEOUT'));
    }, ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function withTransientRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
      const retryable =
        !msg.includes('march_timeout') &&
        (msg.includes('503') ||
          msg.includes('502') ||
          msg.includes('unavailable') ||
          msg.includes('fetch failed') ||
          msg.includes('econnreset'));
      if (!retryable || attempt === maxAttempts) break;
      await new Promise((r) => setTimeout(r, 400 * attempt));
    }
  }
  throw lastErr;
}

const app = express();
app.use(express.json({ limit: '64kb' }));

function buildLocalOrvenFallback(
  message: string,
  context: string
): { reply: string; actions: Array<Record<string, unknown>> } {
  const low = message.toLowerCase();
  const actions: Array<Record<string, unknown>> = [];

  if (/\b(cobra|cobrar|finaliza|finalizar|pagar)\b.*\bcarrito\b|\bcobra\s+todo\b/i.test(low)) {
    actions.push({ type: 'finalizar_carrito' });
    return {
      reply: 'Listo, estoy cobrando todo lo que tienes en el carrito.',
      actions,
    };
  }

  // Extract budget stats from context if present
  const moneyLine = context.split('\n').find((l) => l.includes('Presupuesto:')) || '';
  const faltantesLine = context.split('\n').find((l) => l.startsWith('Lista faltantes:')) || '';
  const carritoLine = context.split('\n').find((l) => l.startsWith('Carrito')) || '';

  if (/(presupuesto|saldo|disponible|gastado|cu[aá]nto tengo|resumen)/i.test(low) && moneyLine) {
    return {
      reply: `Tu resumen actual: ${moneyLine.replace(/\|/g, ',')}.`,
      actions: [],
    };
  }
  if (/(falta|faltante|lista de tienda|pendiente)/i.test(low) && faltantesLine) {
    return {
      reply: `${faltantesLine}.`,
      actions: [],
    };
  }
  if (/(carrito)/i.test(low) && !/(agrega|mete|pon|a[ñn]ade)/i.test(low) && carritoLine) {
    return {
      reply: `${carritoLine}.`,
      actions: [],
    };
  }

  // Quick deterministic parse for "compré X panes por 1.50" or "agrega 2 arroz al carrito"
  const buyMatch = message.match(
    /(?:compr[eé]|anota(?:\s+compra)?|registra|gast[eé]|agrega(?:\s+al\s+carrito)?|mete(?:\s+al\s+carrito)?|pon(?:\s+al\s+carrito)?)\s+(?:(\d+(?:[.,]\d+)?)\s+)?(?:(kilos?|kg|libras?|lbs?|gramos?|gr?|litros?|lts?|l|ml|unidades?|und|paquetes?|fundas?)\s+(?:de\s+)?)?([a-zA-ZáéíóúÁÉÍÓÚñÑ\s]{2,40}?)(?:\s+(?:al\s+carrito|a\s+la\s+lista))?(?:\s+(?:por|en|de|a)\s+\$?\s*(\d+(?:[.,]\d+)?))?(?:[.,!?\s]*)$/i
  );
  if (buyMatch) {
    const qty = Math.max(0.001, Number((buyMatch[1] || '1').replace(',', '.')) || 1);
    const rawUnit = (buyMatch[2] || '').toLowerCase();
    const rawName = (buyMatch[3] || '').replace(/\b(al carrito|en el carrito|a la lista)\b/gi, '').trim();
    const rawAmt = Number((buyMatch[4] || '0').replace(',', '.')) || 0;
    const isCart = /carrito/i.test(low);
    const isList = /lista/i.test(low);
    let unidad = 'und';
    if (/^(kg|kilo|kilos)$/.test(rawUnit)) unidad = 'kg';
    else if (/^(lb|lbs|libra|libras)$/.test(rawUnit)) unidad = 'lb';
    else if (/^(g|gr|gramo|gramos)$/.test(rawUnit)) unidad = 'g';
    else if (/^(l|lt|lts|litro|litros)$/.test(rawUnit)) unidad = 'lt';
    else if (/^(ml)$/.test(rawUnit)) unidad = 'ml';

    if (rawName) {
      const cleanName = rawName.charAt(0).toUpperCase() + rawName.slice(1);
      if (isList) {
        return {
          reply: `Agregué ${cleanName} a tu lista de tienda.`,
          actions: [{ type: 'add_lista', nombre: cleanName }],
        };
      }
      const isTotal = /\b(por|en)\b/i.test(low);
      const actType = isCart ? 'add_carrito' : 'add_compra';
      return {
        reply: isCart
          ? `Agregué ${qty} ${unidad} de ${cleanName} al carrito.`
          : `Registré la compra de ${qty} ${unidad} de ${cleanName}.`,
        actions: [
          {
            type: actType,
            nombre: cleanName,
            cantidad: qty,
            unidad,
            categoria: 'comida',
            precio: isTotal ? 0 : rawAmt,
            total: isTotal ? rawAmt : 0,
          },
        ],
      };
    }
  }

  return {
    reply:
      'Aquí estoy para ayudarte con tu presupuesto, lista o compras. Por ejemplo dime: "compré 2 panes por 1" o "¿cómo está mi presupuesto?".',
    actions: [],
  };
}

app.post('/api/orven/chat', async (req: Request, res: Response) => {
  try {
    if (!GEMINI_KEY) {
      res.status(503).json({
        error:
          'Falta configurar GEMINI_API_KEY en el servidor (Settings > Secrets).',
      });
      return;
    }

    const body = req.body as {
      message?: unknown;
      context?: unknown;
      history?: unknown;
      training?: unknown;
      model?: unknown;
    };

    const message = String(body?.message ?? '').trim().slice(0, 1500);
    if (!message) {
      res.status(400).json({ error: 'El mensaje está vacío.' });
      return;
    }

    const requestedPlus = String(body?.model ?? '').trim().toLowerCase() === 'march_plus';
    const activeModelLabel = requestedPlus ? 'March-0.01 Plus' : 'March-0.01';
    const primaryModel = requestedPlus ? 'gemini-3-flash-preview' : 'gemini-3.5-flash-lite';
    const context = String(body?.context ?? '').trim().slice(0, 2400);
    const training = String(body?.training ?? '').trim().slice(0, 3200);
    const rawHistory = Array.isArray(body?.history) ? body.history : [];
    const historyLines = rawHistory
      .slice(-4)
      .map((item) => {
        const entry = item as { role?: unknown; text?: unknown };
        const roleLabel = entry?.role === 'user' ? 'U' : 'IA';
        const txt = String(entry?.text ?? '').trim().slice(0, 350);
        return txt ? `${roleLabel}: ${txt}` : '';
      })
      .filter(Boolean)
      .join('\n');

    const promptParts = [
      historyLines ? `Contexto previo:\n${historyLines}` : '',
      `Usuario: ${message}`,
    ]
      .filter(Boolean)
      .join('\n');

    const systemInstruction = [
      `Eres Orven IA (motor ${activeModelLabel}), asistente rápido por voz de Cuidapp Ahorro.`,
      requestedPlus
        ? 'Responde en español natural en 1 a 3 frases claras y útiles con buen criterio de ahorro (sin Markdown ni tablas).'
        : 'Responde en español natural en 1 o 2 frases cortas (sin Markdown ni tablas).',
      'REGLAS EXACTAS PARA "actions":',
      '1) add_compra: si dice "compré", "anota compra", "registra", "gasté X en Y", "agrega una compra". Suma directo al gastado.',
      '2) add_carrito: si dice "agrega al carrito", "mete al carrito", "pon al carrito".',
      '3) add_producto: SOLO si pide guardar/registrar un precio de referencia en el CATÁLOGO (ej. "guarda en el catálogo", "agrega el producto arroz a 1.50 el kilo").',
      '4) add_lista: si dice "pon en la lista", "me falta", "anota para comprar", "lista de tienda". (1 acción por artículo).',
      '5) add_gasto_general: servicios/cuentas/pasajes/renta (ej. "pagué 25 de internet", "gasto de luz 18").',
      '6) finalizar_carrito: si dice "cobra todo", "finalizar carrito", "pagar carrito".',
      'PRECIOS (MUY IMPORTANTE):',
      '- "precio" = precio UNITARIO por 1 unidad (ej. "2 kilos de pollo a 3 cada kilo" -> cantidad=2, unidad="kg", precio=3, total=6).',
      '- "total" = monto TOTAL pagado (ej. "compré 3 panes por 1.50" o "2 libras de arroz en 2 dólares" -> cantidad=3, total=1.50, precio=0.50).',
      '- Si el usuario NO dio precio, deja precio=0 y total=0 (Cuidapp buscará en el catálogo).',
      'UNIDADES: kg (kilo/s), lb (libra/s), g (gramo/s), lt (litro/s), ml (mililitro/s), und (unidad/es, pieza/s, funda/s, paquete/s, cubeta/s).',
      'CATEGORIAS: comida (alimentos/bebidas), hogar (limpieza/aseo/papel/jabón), hormiga (golosinas/café/snacks/antojos).',
      'Si solo hace una pregunta, devuelve actions: [].',
      'Pon el "nombre" limpio y con mayúscula inicial (ej. "Arroz blanco", "Pollo", "Pan").',
      training
        ? `ENTRENAMIENTO PERSONALIZADO DEL ADMINISTRADOR (síguelo siempre sin romper el formato JSON ni las reglas de acciones):\n${training}`
        : '',
      context ? `Datos reales del usuario:\n${context}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const runChat = (modelId: string) =>
      ai.interactions.create({
        model: modelId,
        input: promptParts,
        system_instruction: systemInstruction,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              reply: { type: 'string' },
              actions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    type: {
                      type: 'string',
                      enum: [
                        'add_producto',
                        'add_carrito',
                        'add_compra',
                        'add_lista',
                        'add_gasto_general',
                        'finalizar_carrito',
                      ],
                    },
                    nombre: { type: 'string' },
                    codigo: { type: 'string' },
                    categoria: {
                      type: 'string',
                      enum: ['comida', 'hogar', 'hormiga'],
                    },
                    unidad: {
                      type: 'string',
                      enum: ['kg', 'lb', 'g', 'lt', 'ml', 'und'],
                    },
                    cantidad: { type: 'number' },
                    precio: { type: 'number' },
                    total: { type: 'number' },
                    urgencia: {
                      type: 'string',
                      enum: ['muy_alta', 'alta', 'baja', 'muy_baja'],
                    },
                  },
                  required: ['type'],
                },
              },
            },
            required: ['reply', 'actions'],
          },
        },
        store: false,
      });

    let rawOutput = '';
    let usedModel = requestedPlus ? 'march_plus' : 'march';
    try {
      let interaction;
      try {
        interaction = await withTimeout(runChat(primaryModel), requestedPlus ? 18000 : 14000);
      } catch (firstErr) {
        const msg = (firstErr instanceof Error ? firstErr.message : String(firstErr)).toLowerCase();
        console.warn('Primer intento /api/orven/chat falló, reintentando:', msg.slice(0, 120));
        // If Plus timed out or errored, seamlessly fall back to fast March-0.01 (flash-lite)
        usedModel = 'march';
        interaction = await withTimeout(runChat('gemini-3.5-flash-lite'), 16000);
      }
      rawOutput = (interaction.output_text || '').trim();
    } catch (jsonErr) {
      console.warn(
        'Fallback texto plano /api/orven/chat:',
        jsonErr instanceof Error ? jsonErr.message : jsonErr
      );
      usedModel = 'march';
      try {
        const plain = await withTimeout(
          ai.interactions.create({
            model: 'gemini-3.5-flash-lite',
            input: promptParts,
            system_instruction: [
              `Eres Orven IA (motor ${activeModelLabel}). Responde en español natural en 1 o 2 frases cortas y claras.`,
              training ? `Entrenamiento del administrador:\n${training}` : '',
              context ? `Datos:\n${context}` : '',
            ]
              .filter(Boolean)
              .join('\n'),
            store: false,
          }),
          12000
        );
        const plainText = (plain.output_text || '').trim();
        if (plainText) {
          res.json({ reply: plainText, actions: [], modelUsed: usedModel });
          return;
        }
      } catch (plainErr) {
        console.warn(
          'Fallback local /api/orven/chat:',
          plainErr instanceof Error ? plainErr.message : plainErr
        );
      }
      // Guarantee Orven IA always answers usefully without showing a timeout cancellation error
      const fallback = buildLocalOrvenFallback(message, context);
      res.json({ ...fallback, modelUsed: 'local' });
      return;
    }

    if (!rawOutput) {
      res.json({ ...buildLocalOrvenFallback(message, context), modelUsed: 'local' });
      return;
    }

    let reply = rawOutput;
    let actions: Array<Record<string, unknown>> = [];
    try {
      const parsed = JSON.parse(rawOutput) as {
        reply?: unknown;
        actions?: unknown;
      };
      if (typeof parsed.reply === 'string' && parsed.reply.trim()) {
        reply = parsed.reply.trim();
      }
      if (Array.isArray(parsed.actions)) {
        actions = parsed.actions.slice(0, 10) as Array<Record<string, unknown>>;
      }
    } catch {
      // keep rawOutput as plain text reply
    }

    res.json({ reply, actions, modelUsed: usedModel });
  } catch (err) {
    console.error('Error en /api/orven/chat:', err);
    const body = req.body as { message?: unknown; context?: unknown };
    res.json(
      buildLocalOrvenFallback(
        String(body?.message ?? ''),
        String(body?.context ?? '')
      )
    );
  }
});

app.post('/api/orven/tts', async (req: Request, res: Response) => {
  try {
    if (!GEMINI_KEY) {
      res.status(503).json({
        error:
          'Falta configurar GEMINI_API_KEY en el servidor (Settings > Secrets).',
      });
      return;
    }

    const body = req.body as {
      text?: unknown;
      voice?: unknown;
      stream?: unknown;
    };

    const text = String(body?.text ?? '')
      .replace(/[*_`#>-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 600);

    if (!text) {
      res.status(400).json({ error: 'No hay texto para convertir a voz.' });
      return;
    }

    const rawVoice = String(body?.voice ?? 'Kore').trim();
    const voice = ALLOWED_VOICES.has(rawVoice) ? rawVoice : 'Kore';
    const wantStream = body?.stream !== false;
    const cacheKey = `${voice}:${text.toLowerCase()}`;

    const sendPcmStreamHeaders = () => {
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('X-Accel-Buffering', 'no');
      res.setHeader('X-Audio-Format', 'pcm-s16le-24000');
      res.flushHeaders();
    };

    // Instant cache hit (<20ms playback!)
    const cached = getCachedTts(cacheKey);
    if (cached) {
      if (wantStream) {
        sendPcmStreamHeaders();
        res.write(cached);
        res.end();
      } else {
        res.json({
          audioBase64: cached.toString('base64'),
          mimeType: 'audio/L16;codec=pcm;rate=24000',
        });
      }
      return;
    }

    const tryDirectRestTts = async (
      model: string,
      promptText: string,
      timeoutMs = 5000
    ): Promise<Buffer | null> => {
      if (isTtsOnCooldown(model)) return null;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(GEMINI_KEY)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: promptText }] }],
              generationConfig: {
                responseModalities: ['AUDIO'],
                speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
              },
            }),
            signal: ctrl.signal,
          }
        );
        if (resp.status === 429) {
          markTtsCooldown(model, 30 * 60 * 1000);
          console.warn(`TTS REST ${model} en enfriamiento por límite 429.`);
          return null;
        }
        if (!resp.ok) {
          const errTxt = await resp.text().catch(() => '');
          console.warn(`TTS REST ${model} HTTP ${resp.status}:`, errTxt.slice(0, 120));
          return null;
        }
        const json = (await resp.json().catch(() => ({}))) as {
          candidates?: Array<{ content?: { parts?: Array<{ inlineData?: { data?: string } }> } }>;
        };
        const b64 = json?.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
        if (!b64) return null;
        return Buffer.from(b64, 'base64');
      } catch (e) {
        if (isTimeoutError(e)) {
          markTtsCooldown(model, 2 * 60 * 1000);
        }
        console.warn(`TTS REST ${model} fallo:`, e instanceof Error ? e.message : e);
        return null;
      } finally {
        clearTimeout(timer);
      }
    };

    if (wantStream) {
      let closed = false;
      res.on('close', () => {
        if (!res.writableEnded) {
          closed = true;
        }
      });

      // 1) Fast streaming on primary model (gemini-3.8-flash-tts ~850ms first chunk!)
      //    Skip flash-lite if it already hit 429 or timed out so we never stall 35s on SDK retries.
      const primaryStreamModels = TTS_STREAM_MODELS.filter((m) => !isTtsOnCooldown(m));
      for (const model of primaryStreamModels) {
        if (closed || res.destroyed || res.writableEnded) return;
        let sentAnyAudio = false;
        const collected: Buffer[] = [];
        try {
          const stream = await withTimeout(
            audioAi.interactions.create({
              model,
              input: text,
              response_format: { type: 'audio' },
              generation_config: {
                speech_config: [{ language: 'es-US', voice }],
              },
              stream: true,
              store: false,
            }),
            5500
          );

          if (closed || res.destroyed || res.writableEnded) return;

          for await (const event of stream) {
            if (closed || res.destroyed || res.writableEnded) break;
            if (event.event_type === 'step.delta' && event.delta.type === 'audio' && event.delta.data) {
              const chunk = Buffer.from(event.delta.data, 'base64');
              collected.push(chunk);
              if (!sentAnyAudio) {
                sentAnyAudio = true;
                sendPcmStreamHeaders();
              }
              res.write(chunk);
            }
          }

          if (sentAnyAudio) {
            if (!closed && !res.destroyed && !res.writableEnded) {
              res.end();
              if (collected.length > 0) setCachedTts(cacheKey, Buffer.concat(collected));
            }
            return;
          }
        } catch (err) {
          if (isRateLimitError(err)) {
            markTtsCooldown(model, 30 * 60 * 1000);
            console.warn(`TTS stream ${model} en enfriamiento 30m por límite 429.`);
          } else if (isTimeoutError(err)) {
            markTtsCooldown(model, 2 * 60 * 1000);
            console.warn(`TTS stream ${model} lento, en enfriamiento 2m.`);
          } else {
            console.warn(`TTS stream ${model} falló:`, err instanceof Error ? err.message : err);
          }
          if (sentAnyAudio) {
            if (!closed && !res.destroyed && !res.writableEnded) res.end();
            return;
          }
        }
      }

      if (closed || res.destroyed || res.writableEnded) return;

      // 2) Fast direct REST fallback (strict 5s timeout, zero SDK retry hang)
      const restCandidates: Array<{ model: string; prompt: string }> = [
        { model: 'gemini-3.8-flash-tts', prompt: text },
        { model: 'gemini-2.5-flash-preview-tts', prompt: `Lee en español con voz natural: ${text}` },
      ];
      for (const candidate of restCandidates) {
        if (closed || res.destroyed || res.writableEnded) return;
        const pcmBuf = await tryDirectRestTts(candidate.model, candidate.prompt, 5000);
        if (pcmBuf && pcmBuf.length > 0 && !closed && !res.destroyed && !res.writableEnded) {
          setCachedTts(cacheKey, pcmBuf);
          sendPcmStreamHeaders();
          res.write(pcmBuf);
          res.end();
          return;
        }
      }

      if (!res.headersSent) {
        res.status(429).json({
          error:
            'La voz realista está ocupada. Se usará la voz instantánea del dispositivo.',
        });
      }
      return;
    }

    // Non-stream JSON path with fast REST fallback
    const pcmBuf =
      (await tryDirectRestTts('gemini-3.8-flash-tts', text, 5000)) ||
      (await tryDirectRestTts(
        'gemini-2.5-flash-preview-tts',
        `Lee en español con voz natural: ${text}`,
        5000
      ));

    if (!pcmBuf || pcmBuf.length === 0) {
      res.status(429).json({
        error:
          'La voz realista está ocupada. Se usará la voz instantánea del dispositivo.',
      });
      return;
    }

    setCachedTts(cacheKey, pcmBuf);
    res.json({
      audioBase64: pcmBuf.toString('base64'),
      mimeType: 'audio/L16;codec=pcm;rate=24000',
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    console.error('Error en /api/orven/tts:', formatted.status, formatted.message);
    if (!res.headersSent) {
      res.status(formatted.status).json({ error: formatted.message });
    } else {
      res.end();
    }
  }
});

const SERVER_BOOT_VERSION = String(Date.now());
let cachedVersionFile: { mtimeMs: number; version: string } | null = null;

function setNoStoreHeaders(res: Response) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
}

function resolveAppVersion(distDir: string): string {
  const versionPath = path.join(distDir, 'version.json');
  try {
    if (IS_PROD && fs.existsSync(versionPath)) {
      const stat = fs.statSync(versionPath);
      if (cachedVersionFile && cachedVersionFile.mtimeMs === stat.mtimeMs) {
        return cachedVersionFile.version;
      }
      const raw = JSON.parse(fs.readFileSync(versionPath, 'utf-8')) as { version?: unknown };
      if (typeof raw?.version === 'string' && raw.version.trim()) {
        cachedVersionFile = { mtimeMs: stat.mtimeMs, version: raw.version.trim() };
        return cachedVersionFile.version;
      }
    }
  } catch {
    // Fall back to boot timestamp
  }
  return SERVER_BOOT_VERSION;
}

async function startServer() {
  const distDir = path.resolve(__dirname, 'dist');

  app.get('/api/version', (_req, res) => {
    setNoStoreHeaders(res);
    res.json({ version: resolveAppVersion(distDir) });
  });

  app.get('/version.json', (_req, res) => {
    setNoStoreHeaders(res);
    res.json({ version: resolveAppVersion(distDir) });
  });

  // Ensure /manifest.webmanifest and /sw.js always return proper MIME types (never HTML fallback)
  app.get('/manifest.webmanifest', (_req, res, next) => {
    setNoStoreHeaders(res);
    const prodManifest = path.join(distDir, 'manifest.webmanifest');
    if (fs.existsSync(prodManifest)) {
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      res.sendFile(prodManifest);
      return;
    }
    next();
  });

  app.get('/sw.js', (_req, res) => {
    const prodSw = path.join(distDir, 'sw.js');
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Service-Worker-Allowed', '/');
    setNoStoreHeaders(res);
    if (IS_PROD && fs.existsSync(prodSw)) {
      res.sendFile(prodSw);
      return;
    }
    // In dev mode, return a self-contained classic SW that claims clients immediately and accepts SKIP_WAITING
    res.send(
      "self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',(e)=>e.waitUntil(self.clients.claim()));self.addEventListener('message',(e)=>{if(e.data&&e.data.type==='SKIP_WAITING')self.skipWaiting();});self.addEventListener('fetch',()=>{});"
    );
  });

  if (!IS_PROD) {
    // HMR WebSockets are disabled in this preview proxy, so serve a clean
    // WebSocket-free /@vite/client module preserving CSS injection and HMR API stubs.
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.send(`
const sheetsMap = new Map();
function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}
function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== '.' && url[0] !== '/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
class ErrorOverlay extends HTMLElement {}
export { ErrorOverlay, createHotContext, injectQuery, removeStyle, updateStyle };
`);
    });

    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    if (fs.existsSync(distDir)) {
      app.use(
        express.static(distDir, {
          setHeaders: (res, filePath) => {
            if (
              filePath.endsWith('index.html') ||
              filePath.endsWith('sw.js') ||
              filePath.endsWith('version.json') ||
              filePath.endsWith('manifest.webmanifest')
            ) {
              setNoStoreHeaders(res);
            }
          },
        })
      );
      app.get('*', (_req, res) => {
        setNoStoreHeaders(res);
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Cuidapp server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();

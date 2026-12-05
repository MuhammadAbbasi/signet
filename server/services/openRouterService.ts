/**
 * OpenRouter Free-Model Client (Server-Side Only)
 *
 * Uses OpenRouter's OpenAI-compatible Chat Completions endpoint (`https://openrouter.ai/api/v1/chat/completions`)
 * with automatic failover across reliable `:free` models so live hackathon demos never fail on rate limits.
 */

const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY?.trim() || '';
const OPENROUTER_MODEL = process.env.OPENROUTER_MODEL?.trim() || 'openrouter/free';
const OPENROUTER_ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';

const FREE_MODEL_FALLBACK_CHAIN: string[] = Array.from(
  new Set([
    OPENROUTER_MODEL,
    'openrouter/free',
    'meta-llama/llama-3.3-70b-instruct:free',
    'google/gemma-3-27b-it:free',
    'qwen/qwen-2.5-72b-instruct:free',
  ])
).filter(Boolean);

export function isOpenRouterConfigured(): boolean {
  return Boolean(OPENROUTER_API_KEY);
}

export function getConfiguredOpenRouterModel(): string {
  return OPENROUTER_MODEL;
}

function extractJsonObject(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('Model response did not contain a JSON object.');
  }
  return JSON.parse(candidate.slice(start, end + 1)) as Record<string, unknown>;
}

export async function callOpenRouterJson(params: {
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
  timeoutMs?: number;
}): Promise<{ data: Record<string, unknown>; modelUsed: string } | null> {
  if (!OPENROUTER_API_KEY) return null;

  const timeoutMs = params.timeoutMs ?? 9000;

  for (const model of FREE_MODEL_FALLBACK_CHAIN) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(OPENROUTER_ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${OPENROUTER_API_KEY}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': process.env.APP_URL || 'http://localhost:3000',
          'X-Title': 'Signet — Stripe Agentic Payment Firewall',
        },
        body: JSON.stringify({
          model,
          temperature: params.temperature ?? 0,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: params.systemPrompt },
            { role: 'user', content: params.userPrompt },
          ],
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        console.warn(`[OpenRouter] Model ${model} returned ${res.status}: ${errText.slice(0, 140)}`);
        continue;
      }

      const json = (await res.json()) as {
        model?: string;
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = json.choices?.[0]?.message?.content;
      if (!content) continue;

      const data = extractJsonObject(content);
      const resolvedModel = json.model || model;
      return {
        data,
        modelUsed: `openrouter:${resolvedModel}`,
      };
    } catch (err) {
      console.warn(`[OpenRouter] Model ${model} failed:`, (err as Error).message);
    } finally {
      clearTimeout(timer);
    }
  }

  return null;
}

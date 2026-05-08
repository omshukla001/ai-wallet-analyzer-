// ─────────────────────────────────────────────────────────
// Cerebras AI client.
// Calls api.cerebras.ai (OpenAI-compatible) for Llama + Qwen models.
//
// Public surface (callAI, getKey/setKey, getModel/setModel, MODELS,
// DEFAULT_CHAT_MODEL, JSON_MODEL, parseJSONLoose, setApiKey) is
// unchanged so existing callers — strategy.jsx, financeCoach.js,
// claude.js, coach.test.mjs — keep working.
//
// Key handling:
//   - User-provided key stored in AsyncStorage under 'paisa.ai.key'
//   - Default key baked in for single-user personal build.
//     WARNING: this ships inside the APK — rotate in Cerebras
//     console before sharing the APK.
// ─────────────────────────────────────────────────────────

// Lazy-load native-only deps so this module can also run under Node test harness.
let _Platform = null;
let _AsyncStorage = null;
async function platform() {
  if (_Platform) return _Platform;
  try { _Platform = (await import('react-native')).Platform; }
  catch { _Platform = { OS: 'node' }; }
  return _Platform;
}
async function asyncStorage() {
  if (_AsyncStorage) return _AsyncStorage;
  try { _AsyncStorage = (await import('@react-native-async-storage/async-storage')).default; }
  catch { _AsyncStorage = { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} }; }
  return _AsyncStorage;
}

const STORAGE_KEY = 'paisa.ai.key';
const MODEL_KEY = 'paisa.ai.model';

// Baked-in default. Rotate via Cerebras console before distributing the APK.
const DEFAULT_KEY = 'csk-fv9rxp99y2rhenptchxp2y4jnfrkrpdmw6tryt3c2den2k65';

// Cerebras model IDs (verified live on this key — 2026-04-24).
// Qwen 3 235B MoE is the chat default — benchmarked sharply more
// accurate on India-specific finance questions than llama3.1-8b
// (which hallucinated PPF/EPF rules in our test). Trades sub-second
// latency for ~2-3s responses, still well inside chat-UI snappy.
// llama3.1-8b stays in the picker for quick-fire questions.
export const DEFAULT_CHAT_MODEL = 'qwen-3-235b-a22b-instruct-2507';
export const JSON_MODEL = 'qwen-3-235b-a22b-instruct-2507';

const API_BASE = 'https://api.cerebras.ai/v1';

export async function getKey() {
  try {
    const P = await platform();
    if (P.OS === 'web') {
      return (typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY)) || DEFAULT_KEY;
    }
    const AS = await asyncStorage();
    return (await AS.getItem(STORAGE_KEY)) || DEFAULT_KEY;
  } catch {
    return DEFAULT_KEY;
  }
}

export async function setKey(key) {
  try {
    const P = await platform();
    if (P.OS === 'web') {
      localStorage.setItem(STORAGE_KEY, key);
    } else {
      const AS = await asyncStorage();
      await AS.setItem(STORAGE_KEY, key);
    }
  } catch {}
}

export async function getModel() {
  try {
    const P = await platform();
    if (P.OS === 'web') {
      return (typeof localStorage !== 'undefined' && localStorage.getItem(MODEL_KEY)) || DEFAULT_CHAT_MODEL;
    }
    const AS = await asyncStorage();
    return (await AS.getItem(MODEL_KEY)) || DEFAULT_CHAT_MODEL;
  } catch {
    return DEFAULT_CHAT_MODEL;
  }
}

export async function setModel(model) {
  try {
    const P = await platform();
    if (P.OS === 'web') {
      localStorage.setItem(MODEL_KEY, model);
    } else {
      const AS = await asyncStorage();
      await AS.setItem(MODEL_KEY, model);
    }
  } catch {}
}

// Back-compat with old callers that imported from utils/claude.js
export const setApiKey = setKey;

// Drop any stored model from the previous (Gemini/Gemma) provider so a
// stale AsyncStorage value doesn't send a Gemma ID to Cerebras.
async function migrateStaleModel() {
  try {
    const P = await platform();
    const stored = P.OS === 'web'
      ? (typeof localStorage !== 'undefined' && localStorage.getItem(MODEL_KEY))
      : await (await asyncStorage()).getItem(MODEL_KEY);
    if (stored && !MODELS.some(m => m.id === stored)) {
      if (P.OS === 'web') localStorage.removeItem(MODEL_KEY);
      else await (await asyncStorage()).removeItem(MODEL_KEY);
    }
  } catch {}
}

export async function callAI({
  system,
  messages,
  temperature = 0.7,
  maxTokens = 1500,
  forceJSON = false,
  modelOverride,
  keyOverride,
  apiBase = API_BASE,
} = {}) {
  const key = keyOverride || await getKey();
  if (!key) throw new Error('No AI API key configured. Add one in Settings.');

  await migrateStaleModel();

  const model = modelOverride
    || (forceJSON ? JSON_MODEL : await getModel());

  // OpenAI-compatible message list. Cerebras supports a native `system`
  // role, so no Gemma-style prepending workaround is needed.
  const chatMessages = [];
  if (system) chatMessages.push({ role: 'system', content: system });
  for (const m of messages || []) {
    chatMessages.push({
      role: m.role === 'model' ? 'assistant' : m.role,
      content: m.content,
    });
  }

  const body = {
    model,
    messages: chatMessages,
    temperature,
    max_tokens: maxTokens,
    ...(forceJSON ? { response_format: { type: 'json_object' } } : {}),
  };

  const url = `${apiBase}/chat/completions`;
  // Retry transient 5xx / 429 with exponential back-off (max 3 attempts).
  let res, lastErrText = '';
  for (let attempt = 0; attempt < 3; attempt++) {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${key}`,
      },
      body: JSON.stringify(body),
    });
    if (res.ok) break;
    const shouldRetry = res.status === 429 || (res.status >= 500 && res.status < 600);
    lastErrText = await res.text().catch(() => '');
    if (!shouldRetry || attempt === 2) break;
    const waitMs = 800 * Math.pow(2, attempt); // 0.8s, 1.6s, then fail
    await new Promise(r => setTimeout(r, waitMs));
  }
  if (!res.ok) {
    throw new Error(`AI ${res.status}: ${lastErrText.slice(0, 300)}`);
  }

  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content;
  if (!text) {
    const finish = data?.choices?.[0]?.finish_reason;
    if (finish && finish !== 'stop') throw new Error(`AI stopped: ${finish}`);
    throw new Error('AI returned empty response');
  }
  return text.trim();
}

// Loose JSON parser — strips markdown fences, tolerates leading/trailing text.
export function parseJSONLoose(raw) {
  if (!raw) throw new Error('Empty response');
  let text = String(raw).trim();
  text = text.replace(/```(?:json)?\s*/gi, '').replace(/```\s*$/g, '').trim();
  try { return JSON.parse(text); } catch {}
  const match = text.match(/\{[\s\S]*\}/);
  if (match) {
    try { return JSON.parse(match[0]); } catch {}
  }
  throw new Error(`Could not parse AI JSON:\n${text.slice(0, 300)}`);
}

export const MODELS = [
  { id: 'llama3.1-8b',                    label: 'Llama 3.1 8B', badge: 'fast' },
  { id: 'qwen-3-235b-a22b-instruct-2507', label: 'Qwen 3 235B',  badge: 'quality' },
];

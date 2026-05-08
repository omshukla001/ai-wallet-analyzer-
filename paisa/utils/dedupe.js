// ─────────────────────────────────────────────────────────
// Transaction dedupe store.
// Prevents the same SMS/UPI transaction from being imported twice
// across paste / inbox scan / PDF / CSV flows, and across sessions.
//
// Storage: AsyncStorage key 'paisa.dedupe.v1'
// Shape:   { [hash]: timestamp }  — timestamps let us purge old entries
// ─────────────────────────────────────────────────────────

import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'paisa.dedupe.v1';
const MAX_ENTRIES = 5000;
const MAX_AGE_MS = 1000 * 60 * 60 * 24 * 365; // 1 year

let cache = null;
let loadPromise = null;
let pendingFlush = null;
let dirty = false;

// Debounce AsyncStorage writes. Many markSeen calls in quick succession
// coalesce into a single serialization + setItem.
const FLUSH_DELAY_MS = 400;

async function load() {
  if (cache) return cache;
  if (loadPromise) return loadPromise;
  loadPromise = (async () => {
    try {
      const raw = await AsyncStorage.getItem(KEY);
      cache = raw ? JSON.parse(raw) : {};
    } catch {
      cache = {};
    }
    return cache;
  })();
  return loadPromise;
}

function capEntries() {
  const keys = Object.keys(cache);
  if (keys.length <= MAX_ENTRIES) return;
  const entries = Object.entries(cache).sort((a, b) => a[1] - b[1]);
  const kept = entries.slice(entries.length - MAX_ENTRIES);
  cache = Object.fromEntries(kept);
}

async function flushNow() {
  if (!dirty || !cache) return;
  dirty = false;
  try {
    capEntries();
    await AsyncStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    // If write failed, mark dirty again so next flush retries.
    dirty = true;
  }
}

function scheduleFlush() {
  dirty = true;
  if (pendingFlush) return;
  pendingFlush = setTimeout(() => {
    pendingFlush = null;
    flushNow();
  }, FLUSH_DELAY_MS);
}

// Caller can await this after a batch if they want to guarantee persistence.
export async function flushDedupe() {
  if (pendingFlush) { clearTimeout(pendingFlush); pendingFlush = null; }
  await flushNow();
}

// Build a stable hash for a parsed SMS / transaction.
// Prefers refId (UPI reference numbers are unique per transaction).
// Falls back to amount|date|merchant combo.
export function hashTransaction(parsed) {
  if (!parsed) return null;
  if (parsed.refId && String(parsed.refId).length >= 8) {
    return 'ref:' + String(parsed.refId).trim();
  }
  const parts = [
    parsed.amount,
    parsed.type || '',
    (parsed.date || '').replace(/[^\w]/g, ''),
    (parsed.time || '').replace(/[^\d]/g, ''),
    ((parsed.personName || parsed.upiId || '').toString().trim().toLowerCase()).slice(0, 20),
  ];
  return 'fb:' + parts.join('|');
}

export async function hasSeen(hash) {
  if (!hash) return false;
  const store = await load();
  return !!store[hash];
}

export async function markSeen(hash) {
  if (!hash) return;
  const store = await load();
  store[hash] = Date.now();
  scheduleFlush();
}

export async function markSeenBatch(hashes) {
  const store = await load();
  const now = Date.now();
  for (const h of hashes) if (h) store[h] = now;
  scheduleFlush();
}

// Split a list of parsed transactions into { fresh, duplicates }.
// Also marks any in-batch collisions as duplicates (same paste containing
// two copies of the same message).
export async function filterDuplicates(parsedList) {
  const store = await load();
  const fresh = [];
  const duplicates = [];
  const seenInBatch = new Set();
  for (const p of parsedList) {
    const h = hashTransaction(p);
    if (!h) { fresh.push(p); continue; }
    if (store[h] || seenInBatch.has(h)) {
      duplicates.push(p);
    } else {
      seenInBatch.add(h);
      p.__hash = h;
      fresh.push(p);
    }
  }
  return { fresh, duplicates };
}

export async function purgeOld() {
  const store = await load();
  const cutoff = Date.now() - MAX_AGE_MS;
  let changed = false;
  for (const [h, ts] of Object.entries(store)) {
    if (typeof ts === 'number' && ts < cutoff) {
      delete store[h];
      changed = true;
    }
  }
  if (changed) scheduleFlush();
}

export async function clearAll() {
  cache = {};
  await AsyncStorage.removeItem(KEY);
}

export async function getStats() {
  const store = await load();
  return { count: Object.keys(store).length };
}

// ─────────────────────────────────────────────────────────
// MERCHANT MEMORY SYSTEM
// Remembers UPI ID / person name → shop name + category
// so next time the same person sends money, it auto-fills.
// ─────────────────────────────────────────────────────────

import { Platform } from 'react-native';

const STORAGE_KEY = 'paisa_merchants';

// In-memory cache
let merchants = {};
let loaded = false;

async function loadMerchants() {
  if (loaded) return;
  try {
    if (Platform.OS === 'web') {
      const data = localStorage.getItem(STORAGE_KEY);
      merchants = data ? JSON.parse(data) : {};
    } else {
      const AsyncStorage = require('@react-native-async-storage/async-storage').default;
      const data = await AsyncStorage.getItem(STORAGE_KEY);
      merchants = data ? JSON.parse(data) : {};
    }
  } catch {
    merchants = {};
  }
  loaded = true;
}

async function saveMerchants() {
  try {
    const data = JSON.stringify(merchants);
    if (Platform.OS === 'web') {
      localStorage.setItem(STORAGE_KEY, data);
    } else {
      const AsyncStorage = require('@react-native-async-storage/async-storage').default;
      await AsyncStorage.setItem(STORAGE_KEY, data);
    }
  } catch (e) {
    console.error('Failed to save merchants:', e);
  }
}

// Generate a lookup key from UPI ID or person name
function getKey(upiId, personName) {
  if (upiId) return `upi:${upiId.toLowerCase().trim()}`;
  if (personName) return `name:${personName.toLowerCase().trim()}`;
  return null;
}

// Look up a merchant by UPI ID or person name
// Returns { shopName, category, lastAmount, count } or null
export async function lookupMerchant(upiId, personName) {
  await loadMerchants();

  // Try UPI ID first (most reliable)
  if (upiId) {
    const key = getKey(upiId, null);
    if (key && merchants[key]) return { ...merchants[key], matchedBy: 'upi' };
  }

  // Try person name
  if (personName) {
    const key = getKey(null, personName);
    if (key && merchants[key]) return { ...merchants[key], matchedBy: 'name' };

    // Fuzzy match: try matching first+last name parts
    const nameLower = personName.toLowerCase().trim();
    for (const [k, v] of Object.entries(merchants)) {
      if (k.startsWith('name:')) {
        const stored = k.replace('name:', '');
        // Match if one contains the other or >70% overlap
        if (stored.includes(nameLower) || nameLower.includes(stored)) {
          return { ...v, matchedBy: 'fuzzy' };
        }
      }
    }
  }

  return null;
}

// Save/update a merchant mapping
export async function saveMerchant(upiId, personName, shopName, category) {
  await loadMerchants();

  const entry = {
    shopName,
    category,
    personName: personName || null,
    upiId: upiId || null,
    lastAmount: null,
    count: 0,
    updatedAt: new Date().toISOString(),
  };

  // Save by UPI ID
  if (upiId) {
    const key = getKey(upiId, null);
    const existing = merchants[key] || {};
    merchants[key] = {
      ...entry,
      count: (existing.count || 0) + 1,
      createdAt: existing.createdAt || new Date().toISOString(),
    };
  }

  // Also save by person name for fallback matching
  if (personName) {
    const key = getKey(null, personName);
    const existing = merchants[key] || {};
    merchants[key] = {
      ...entry,
      count: (existing.count || 0) + 1,
      createdAt: existing.createdAt || new Date().toISOString(),
    };
  }

  await saveMerchants();
}

// Update the last amount for a merchant
export async function updateMerchantAmount(upiId, personName, amount) {
  await loadMerchants();
  const keys = [getKey(upiId, null), getKey(null, personName)].filter(Boolean);
  for (const key of keys) {
    if (merchants[key]) {
      merchants[key].lastAmount = amount;
      merchants[key].count = (merchants[key].count || 0) + 1;
      merchants[key].updatedAt = new Date().toISOString();
    }
  }
  await saveMerchants();
}

// Get all saved merchants (for settings/debug)
export async function getAllMerchants() {
  await loadMerchants();
  return Object.entries(merchants).map(([key, value]) => ({
    key,
    ...value,
  }));
}

// Delete a merchant mapping
export async function deleteMerchant(upiId, personName) {
  await loadMerchants();
  const keys = [getKey(upiId, null), getKey(null, personName)].filter(Boolean);
  for (const key of keys) {
    delete merchants[key];
  }
  await saveMerchants();
}

// Auto-categorize based on common merchant names
export function suggestCategory(shopName, personName, upiId) {
  const text = `${shopName || ''} ${personName || ''} ${upiId || ''}`.toLowerCase();

  if (/swiggy|zomato|dunzo.*food|uber\s*eats/i.test(text)) return 'fastfood';
  if (/dmart|bigbasket|blinkit|zepto|grofers|more\s*mega/i.test(text)) return 'groceries';
  if (/uber|ola|rapido|metro|bmtc|namma/i.test(text)) return 'transport';
  if (/amazon|flipkart|myntra|ajio|meesho|nykaa/i.test(text)) return 'shopping';
  if (/netflix|hotstar|spotify|prime|youtube|jio\s*cinema/i.test(text)) return 'subscriptions';
  if (/hp\s*petrol|bharat\s*petroleum|indian\s*oil|shell|petrol|fuel/i.test(text)) return 'fuel';
  if (/bescom|bwssb|act\s*fibernet|airtel|jio|vi\s*prepaid|electricity|wifi/i.test(text)) return 'utilities';
  if (/rent|landlord|house\s*rent|pg\s*rent/i.test(text)) return 'rent';
  if (/gym|cult\.fit|apollo|medplus|pharma|doctor|hospital/i.test(text)) return 'health';
  if (/pvr|inox|bookmyshow|gaming|steam/i.test(text)) return 'entertainment';
  if (/udemy|coursera|unacademy|byju|school|college|tuition/i.test(text)) return 'education';
  if (/restaurant|cafe|starbucks|ccd|chai|biryani|pizza|burger/i.test(text)) return 'food';

  return null;
}

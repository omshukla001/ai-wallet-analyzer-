import { Platform } from 'react-native';
import { seedData } from './seed';

let db = null;
let isWeb = Platform.OS === 'web';

// ─── Web In-Memory DB (localStorage-backed) ────────────────────────────────
class WebDB {
  constructor() {
    const stored = localStorage.getItem('paisa_db');
    if (stored) {
      const parsed = JSON.parse(stored);
      this.transactions = parsed.transactions || [];
      this.settings = parsed.settings || {};
      this.nextId = parsed.nextId || 1;
    } else {
      this.transactions = [];
      this.settings = {};
      this.nextId = 1;
    }
  }

  save() {
    localStorage.setItem('paisa_db', JSON.stringify({
      transactions: this.transactions,
      settings: this.settings,
      nextId: this.nextId,
    }));
  }

  async execAsync() {}

  async runAsync(sql, params = []) {
    if (sql.startsWith('INSERT INTO transactions')) {
      const t = {
        id: this.nextId++,
        type: params[0],
        amount: params[1],
        category: params[2],
        note: params[3] || '',
        date: params[4],
        time: params[5] || null,
        created_at: params[6],
      };
      this.transactions.push(t);
      this.save();
      return { lastInsertRowId: t.id };
    }
    if (sql.startsWith('DELETE FROM transactions WHERE id')) {
      this.transactions = this.transactions.filter(t => t.id !== params[0]);
      this.save();
      return {};
    }
    if (sql.startsWith('INSERT OR REPLACE INTO settings')) {
      this.settings[params[0]] = params[1];
      this.save();
      return {};
    }
    if (sql.startsWith('DELETE FROM transactions;')) {
      this.transactions = [];
      this.settings = {};
      this.save();
      return {};
    }
    return {};
  }

  async getFirstAsync(sql, params = []) {
    if (sql.includes('FROM settings WHERE key')) {
      const val = this.settings[params[0]];
      return val !== undefined ? { value: val } : null;
    }
    if (sql.includes("SUM(amount)") && sql.includes("type = 'income'")) {
      const month = params[0];
      const total = this.transactions
        .filter(t => t.type === 'income' && t.date.startsWith(month))
        .reduce((s, t) => s + t.amount, 0);
      return { total };
    }
    if (sql.includes("SUM(amount)") && sql.includes("type = 'expense'")) {
      const month = params[0];
      const total = this.transactions
        .filter(t => t.type === 'expense' && t.date.startsWith(month))
        .reduce((s, t) => s + t.amount, 0);
      return { total };
    }
    return null;
  }

  async getAllAsync(sql, params = []) {
    // Get transactions with filters
    if (sql.includes('FROM transactions') && sql.includes('ORDER BY')) {
      let results = [...this.transactions];

      // Month filter
      if (sql.includes("strftime('%Y-%m', date) = ?")) {
        const month = params[0];
        results = results.filter(t => t.date.startsWith(month));
        if (sql.includes("type = ?")) results = results.filter(t => t.type === params[1]);
      }
      // Type filter
      else if (sql.includes('AND type = ?') && params.length >= 2) {
        const month = params[0];
        results = results.filter(t => t.date.startsWith(month) && t.type === params[1]);
      }

      // Search
      if (sql.includes('note LIKE')) {
        const search = params[params.length - 2]?.replace(/%/g, '').toLowerCase();
        if (search) {
          results = results.filter(t =>
            t.note.toLowerCase().includes(search) || t.category.toLowerCase().includes(search)
          );
        }
      }

      // Category grouping
      if (sql.includes('GROUP BY category')) {
        const groups = {};
        results.forEach(t => {
          if (!groups[t.category]) groups[t.category] = 0;
          groups[t.category] += t.amount;
        });
        return Object.entries(groups)
          .map(([category, total]) => ({ category, total }))
          .sort((a, b) => b.total - a.total);
      }

      // Date grouping (daily spending)
      if (sql.includes('GROUP BY date')) {
        const groups = {};
        results.forEach(t => {
          if (t.type === 'expense') {
            if (!groups[t.date]) groups[t.date] = 0;
            groups[t.date] += t.amount;
          }
        });
        return Object.entries(groups)
          .map(([date, total]) => ({ date, total }))
          .sort((a, b) => a.date.localeCompare(b.date));
      }

      // Limit
      if (sql.includes('LIMIT')) {
        const limitMatch = sql.match(/LIMIT\s+\?/);
        if (limitMatch) {
          const limit = params[params.length - 1];
          results = results.slice(0, limit);
        }
      }

      results.sort((a, b) =>
        b.date.localeCompare(a.date)
        || (b.time || '').localeCompare(a.time || '')
        || (b.created_at || '').localeCompare(a.created_at || '')
      );
      return results;
    }

    // Generic all transactions query
    if (sql.includes('SELECT * FROM transactions')) {
      return [...this.transactions].sort((a, b) =>
        b.date.localeCompare(a.date)
        || (b.time || '').localeCompare(a.time || '')
        || (b.created_at || '').localeCompare(a.created_at || '')
      );
    }

    return [];
  }
}

// ─── Native SQLite DB ──────────────────────────────────────────────────────
async function initNativeDB() {
  const SQLite = require('expo-sqlite');
  db = await SQLite.openDatabaseAsync('paisa.db');

  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS transactions (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      type        TEXT NOT NULL,
      amount      REAL NOT NULL,
      category    TEXT NOT NULL,
      note        TEXT DEFAULT '',
      date        TEXT NOT NULL,
      time        TEXT,
      created_at  TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS budgets (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      category    TEXT NOT NULL,
      monthly_limit REAL NOT NULL,
      month       TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS settings (
      key         TEXT PRIMARY KEY,
      value       TEXT
    );
  `);

  // Migration: add `time` column to existing databases that predate this schema.
  try {
    await db.execAsync('ALTER TABLE transactions ADD COLUMN time TEXT');
  } catch (e) {
    // Column already exists → SQLite throws "duplicate column name" — ignore.
    if (!/duplicate column|already exists/i.test(String(e?.message || e))) {
      console.warn('[paisa] time-column migration:', e);
    }
  }

  return db;
}

export async function initDB() {
  if (isWeb) {
    db = new WebDB();
  } else {
    await initNativeDB();
  }

  const seeded = await getSetting('seeded');
  if (!seeded) {
    await seedData(db);
    await setSetting('seeded', 'true');
  }

  return db;
}

export function getDB() {
  return db;
}

export async function addTransaction(type, amount, category, note, date, time = null) {
  const created_at = new Date().toISOString();
  // If no explicit time, use the current HH:MM:SS so bulk-saved SMS keep their
  // insertion order visible within a day.
  const finalTime = time || created_at.slice(11, 19);
  const result = await db.runAsync(
    'INSERT INTO transactions (type, amount, category, note, date, time, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [type, amount, category, note || '', date, finalTime, created_at]
  );
  return result.lastInsertRowId;
}

export async function deleteTransaction(id) {
  await db.runAsync('DELETE FROM transactions WHERE id = ?', [id]);
}

export async function getTransactions({ month, type, search } = {}) {
  if (isWeb) {
    let results = [...db.transactions];
    if (month) results = results.filter(t => t.date.startsWith(month));
    if (type && type !== 'all') results = results.filter(t => t.type === type);
    if (search) {
      const s = search.toLowerCase();
      results = results.filter(t => t.note.toLowerCase().includes(s) || t.category.toLowerCase().includes(s));
    }
    results.sort((a, b) =>
      b.date.localeCompare(a.date)
      || (b.time || '').localeCompare(a.time || '')
      || (b.created_at || '').localeCompare(a.created_at || '')
    );
    return results;
  }

  let query = 'SELECT * FROM transactions WHERE 1=1';
  const params = [];
  if (month) { query += " AND strftime('%Y-%m', date) = ?"; params.push(month); }
  if (type && type !== 'all') { query += ' AND type = ?'; params.push(type); }
  if (search) { query += ' AND (note LIKE ? OR category LIKE ?)'; params.push(`%${search}%`, `%${search}%`); }
  query += " ORDER BY date DESC, COALESCE(time, '00:00:00') DESC, created_at DESC";
  return await db.getAllAsync(query, params);
}

export async function getMonthSummary(month) {
  if (isWeb) {
    const txns = db.transactions.filter(t => t.date.startsWith(month));
    const totalIncome = txns.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0);
    const totalExpenses = txns.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
    const catGroups = {};
    txns.filter(t => t.type === 'expense').forEach(t => {
      catGroups[t.category] = (catGroups[t.category] || 0) + t.amount;
    });
    const byCategory = Object.entries(catGroups)
      .map(([category, total]) => ({ category, total }))
      .sort((a, b) => b.total - a.total);
    return { totalIncome, totalExpenses, balance: totalIncome - totalExpenses, byCategory, month };
  }

  const incomeRow = await db.getFirstAsync(
    "SELECT COALESCE(SUM(amount), 0) as total FROM transactions WHERE type = 'income' AND strftime('%Y-%m', date) = ?",
    [month]
  );
  const expenseRow = await db.getFirstAsync(
    "SELECT COALESCE(SUM(amount), 0) as total FROM transactions WHERE type = 'expense' AND strftime('%Y-%m', date) = ?",
    [month]
  );
  const categories = await db.getAllAsync(
    "SELECT category, SUM(amount) as total FROM transactions WHERE type = 'expense' AND strftime('%Y-%m', date) = ? GROUP BY category ORDER BY total DESC",
    [month]
  );
  const totalIncome = incomeRow?.total || 0;
  const totalExpenses = expenseRow?.total || 0;
  return { totalIncome, totalExpenses, balance: totalIncome - totalExpenses, byCategory: categories, month };
}

export async function getLast6MonthsSummary() {
  const months = [];
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    months.push(await getMonthSummary(month));
  }
  return months;
}

export async function getLast3MonthsSummary() {
  const months = [];
  const now = new Date();
  for (let i = 2; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    months.push(await getMonthSummary(month));
  }
  return months;
}

export async function getRecentTransactions(limit = 5) {
  if (isWeb) {
    return [...db.transactions]
      .sort((a, b) =>
        b.date.localeCompare(a.date)
        || (b.time || '').localeCompare(a.time || '')
        || (b.created_at || '').localeCompare(a.created_at || '')
      )
      .slice(0, limit);
  }
  return await db.getAllAsync(
    "SELECT * FROM transactions ORDER BY date DESC, COALESCE(time, '00:00:00') DESC, created_at DESC LIMIT ?",
    [limit]
  );
}

export async function getDailySpending(month) {
  if (isWeb) {
    const groups = {};
    db.transactions
      .filter(t => t.type === 'expense' && t.date.startsWith(month))
      .forEach(t => { groups[t.date] = (groups[t.date] || 0) + t.amount; });
    return Object.entries(groups)
      .map(([date, total]) => ({ date, total }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }
  return await db.getAllAsync(
    "SELECT date, SUM(amount) as total FROM transactions WHERE type = 'expense' AND strftime('%Y-%m', date) = ? GROUP BY date ORDER BY date",
    [month]
  );
}

// ─── Budgets ──────────────────────────────────────────────

export async function getBudgets() {
  if (isWeb) {
    return Object.entries(db.settings || {})
      .filter(([k]) => k.startsWith('budget.'))
      .map(([k, v]) => ({ category: k.slice(7), monthly_limit: Number(v) || 0 }))
      .filter(b => b.monthly_limit > 0);
  }
  const rows = await db.getAllAsync("SELECT category, monthly_limit FROM budgets WHERE month = 'default'");
  return rows || [];
}

export async function setBudget(category, monthlyLimit) {
  if (!category) return;
  if (isWeb) {
    if (!monthlyLimit || monthlyLimit <= 0) {
      delete db.settings['budget.' + category];
    } else {
      db.settings['budget.' + category] = monthlyLimit;
    }
    db.save();
    return;
  }
  // Remove any existing default-budget row first, then insert if positive.
  await db.runAsync("DELETE FROM budgets WHERE category = ? AND month = 'default'", [category]);
  if (monthlyLimit && monthlyLimit > 0) {
    await db.runAsync(
      "INSERT INTO budgets (category, monthly_limit, month) VALUES (?, ?, 'default')",
      [category, monthlyLimit]
    );
  }
}

export async function getSetting(key) {
  if (isWeb) {
    return db.settings[key] || null;
  }
  const row = await db.getFirstAsync('SELECT value FROM settings WHERE key = ?', [key]);
  return row?.value || null;
}

export async function setSetting(key, value) {
  if (isWeb) {
    db.settings[key] = value;
    db.save();
    return;
  }
  await db.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [key, value]);
}

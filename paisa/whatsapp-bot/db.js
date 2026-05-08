const Database = require('better-sqlite3');
const dayjs    = require('dayjs');
const path     = require('path');

function getDB() {
  const dbPath = process.env.DB_PATH || path.join(require('os').homedir(), 'paisa-data', 'paisa.db');
  return new Database(dbPath, { readonly: true });
}

function currentMonth() { return dayjs().format('YYYY-MM'); }

function getMonthSummary(month = currentMonth()) {
  const db = getDB();
  const rows = db.prepare(`
    SELECT type, SUM(amount) as total
    FROM transactions
    WHERE strftime('%Y-%m', date) = ?
    GROUP BY type
  `).all(month);
  const income   = rows.find(r => r.type === 'income')?.total  || 0;
  const expenses = rows.find(r => r.type === 'expense')?.total || 0;
  db.close();
  return { income, expenses, balance: income - expenses, month };
}

function getCategoryBreakdown(month = currentMonth()) {
  const db = getDB();
  const rows = db.prepare(`
    SELECT category, SUM(amount) as total
    FROM transactions
    WHERE type = 'expense' AND strftime('%Y-%m', date) = ?
    GROUP BY category
    ORDER BY total DESC
  `).all(month);
  db.close();
  return rows;
}

function getTodayTransactions() {
  const db    = getDB();
  const today = dayjs().format('YYYY-MM-DD');
  const rows  = db.prepare(`
    SELECT * FROM transactions WHERE date = ? ORDER BY COALESCE(time, '00:00:00') DESC, created_at DESC
  `).all(today);
  db.close();
  return rows;
}

function getWeekSummary() {
  const db    = getDB();
  const start = dayjs().startOf('week').format('YYYY-MM-DD');
  const end   = dayjs().format('YYYY-MM-DD');
  const rows  = db.prepare(`
    SELECT type, SUM(amount) as total
    FROM transactions
    WHERE date BETWEEN ? AND ?
    GROUP BY type
  `).all(start, end);
  const expenses = rows.find(r => r.type === 'expense')?.total || 0;
  const income   = rows.find(r => r.type === 'income')?.total  || 0;
  db.close();
  return { expenses, income, start, end };
}

function getLast3Months() {
  const db     = getDB();
  const months = [];
  for (let i = 2; i >= 0; i--) {
    const month = dayjs().subtract(i, 'month').format('YYYY-MM');
    const summary = db.prepare(`
      SELECT type, SUM(amount) as total
      FROM transactions
      WHERE strftime('%Y-%m', date) = ?
      GROUP BY type
    `).all(month);
    const cats = db.prepare(`
      SELECT category, SUM(amount) as total
      FROM transactions
      WHERE type = 'expense' AND strftime('%Y-%m', date) = ?
      GROUP BY category ORDER BY total DESC
    `).all(month);
    months.push({
      month,
      income:    summary.find(r => r.type === 'income')?.total  || 0,
      expenses:  summary.find(r => r.type === 'expense')?.total || 0,
      byCategory: cats,
    });
  }
  db.close();
  return months;
}

function getMonthlyIncome() {
  try {
    const db  = getDB();
    const row = db.prepare(`SELECT value FROM settings WHERE key = 'monthly_income'`).get();
    db.close();
    return row ? parseFloat(row.value) : parseFloat(process.env.MONTHLY_INCOME || 65000);
  } catch {
    return parseFloat(process.env.MONTHLY_INCOME || 65000);
  }
}

module.exports = {
  getMonthSummary,
  getCategoryBreakdown,
  getTodayTransactions,
  getWeekSummary,
  getLast3Months,
  getMonthlyIncome,
};

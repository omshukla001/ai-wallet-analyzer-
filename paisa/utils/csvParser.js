// ─────────────────────────────────────────────────────────
// CSV / FILE TRANSACTION PARSER
// Parses bank statements, PhonePe exports, Google Pay,
// Paytm, and generic CSV/Excel transaction files.
// ─────────────────────────────────────────────────────────

import { suggestCategory } from './merchantMemory';

// ── CSV PARSER ───────────────────────────────────────────
function parseCSVLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseCSV(text) {
  const lines = text.split(/\r?\n/).filter(l => l.trim());
  if (lines.length < 2) return { headers: [], rows: [] };
  const headers = parseCSVLine(lines[0]).map(h => h.toLowerCase().replace(/[^a-z0-9]/g, '_'));
  const rows = lines.slice(1).map(line => {
    const values = parseCSVLine(line);
    const row = {};
    headers.forEach((h, i) => { row[h] = values[i] || ''; });
    return row;
  });
  return { headers, rows };
}

// ── COLUMN DETECTION ─────────────────────────────────────
// Auto-detect which columns map to date, amount, type, description etc.

const DATE_COLUMNS = ['date', 'transaction_date', 'txn_date', 'value_date', 'posting_date', 'trans_date', 'created_at', 'timestamp', 'time'];
const AMOUNT_COLUMNS = ['amount', 'transaction_amount', 'txn_amount', 'debit', 'credit', 'withdrawal', 'deposit', 'value', 'money'];
const DEBIT_COLUMNS = ['debit', 'withdrawal', 'debit_amount', 'dr', 'spent', 'paid'];
const CREDIT_COLUMNS = ['credit', 'deposit', 'credit_amount', 'cr', 'received'];
const DESC_COLUMNS = ['description', 'narration', 'particulars', 'details', 'remark', 'remarks', 'note', 'notes', 'transaction_details', 'merchant', 'merchant_name', 'name', 'to', 'from', 'beneficiary', 'payee'];
const TYPE_COLUMNS = ['type', 'transaction_type', 'txn_type', 'cr_dr', 'dr_cr', 'mode'];
const REF_COLUMNS = ['reference', 'ref_no', 'reference_no', 'utr', 'txn_id', 'transaction_id', 'upi_ref'];
const BALANCE_COLUMNS = ['balance', 'closing_balance', 'available_balance', 'running_balance'];

function findColumn(headers, candidates) {
  for (const candidate of candidates) {
    const found = headers.find(h => h === candidate || h.includes(candidate));
    if (found) return found;
  }
  return null;
}

// ── AMOUNT PARSING ───────────────────────────────────────
function parseAmount(str) {
  if (!str) return 0;
  const cleaned = str.replace(/[₹,\s"'INRRs.]/gi, '').replace(/[()]/g, '').trim();
  const num = parseFloat(cleaned);
  return isNaN(num) ? 0 : Math.abs(num);
}

// ── DATE PARSING ─────────────────────────────────────────
function parseDate(str) {
  if (!str) return null;
  const s = str.trim().replace(/["']/g, '');

  // DD/MM/YYYY or DD-MM-YYYY
  let m = s.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
  if (m) {
    const day = m[1].padStart(2, '0');
    const mon = m[2].padStart(2, '0');
    let year = m[3];
    if (year.length === 2) year = '20' + year;
    // If month > 12, swap day/month (American format)
    if (parseInt(mon) > 12) return `${year}-${day}-${mon}`;
    return `${year}-${mon}-${day}`;
  }

  // YYYY-MM-DD
  m = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return s.slice(0, 10);

  // DD Mon YYYY
  const months = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };
  m = s.match(/(\d{1,2})[\s-]+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[\s-]+(\d{2,4})/i);
  if (m) {
    let year = m[3];
    if (year.length === 2) year = '20' + year;
    return `${year}-${months[m[2].toLowerCase().slice(0, 3)]}-${m[1].padStart(2, '0')}`;
  }

  return null;
}

// ── TYPE DETECTION ───────────────────────────────────────
function detectType(row, typeCol, debitCol, creditCol, amountCol, descCol) {
  // Explicit type column
  if (typeCol && row[typeCol]) {
    const t = row[typeCol].toLowerCase();
    if (/debit|dr|expense|paid|sent|withdrawal/i.test(t)) return 'expense';
    if (/credit|cr|income|received|deposit/i.test(t)) return 'income';
  }

  // Separate debit/credit columns
  if (debitCol && creditCol) {
    const debit = parseAmount(row[debitCol]);
    const credit = parseAmount(row[creditCol]);
    if (debit > 0 && credit === 0) return 'expense';
    if (credit > 0 && debit === 0) return 'income';
  }

  // Negative amount = expense
  if (amountCol && row[amountCol]) {
    const raw = row[amountCol].replace(/[₹,\s"'INRRs.]/gi, '').trim();
    if (raw.startsWith('-') || raw.startsWith('(')) return 'expense';
  }

  // Keywords in description
  if (descCol && row[descCol]) {
    const desc = row[descCol].toLowerCase();
    if (/salary|credit|received|deposit|refund|cashback/i.test(desc)) return 'income';
    if (/debit|paid|purchase|transfer|withdrawn|emi|payment/i.test(desc)) return 'expense';
  }

  return 'expense'; // default
}

// ── UPI ID from description ──────────────────────────────
function extractUpiFromDesc(desc) {
  if (!desc) return null;
  const m = desc.match(/([a-zA-Z0-9._-]+@(?:ybl|paytm|oksbi|okaxis|okicici|okhdfcbank|okboi|upi|apl|ibl|axl|phonepe|boi))/i);
  return m ? m[1].toLowerCase() : null;
}

// ── MAIN PARSER ──────────────────────────────────────────
export function parseTransactionFile(text, fileType = 'csv') {
  const results = [];

  if (fileType === 'csv' || fileType === 'txt') {
    const { headers, rows } = parseCSV(text);
    if (rows.length === 0) return { transactions: [], error: 'No data rows found in file', headers };

    // Auto-detect columns
    const dateCol   = findColumn(headers, DATE_COLUMNS);
    const amountCol = findColumn(headers, AMOUNT_COLUMNS);
    const debitCol  = findColumn(headers, DEBIT_COLUMNS);
    const creditCol = findColumn(headers, CREDIT_COLUMNS);
    const descCol   = findColumn(headers, DESC_COLUMNS);
    const typeCol   = findColumn(headers, TYPE_COLUMNS);
    const refCol    = findColumn(headers, REF_COLUMNS);
    const balCol    = findColumn(headers, BALANCE_COLUMNS);

    // Must have at least amount or debit/credit column
    if (!amountCol && !debitCol && !creditCol) {
      return {
        transactions: [],
        error: `Could not find amount column. Found columns: ${headers.join(', ')}`,
        headers,
        suggestion: 'Make sure your CSV has a column named "Amount", "Debit", or "Credit"',
      };
    }

    for (const row of rows) {
      const type = detectType(row, typeCol, debitCol, creditCol, amountCol, descCol);

      let amount = 0;
      if (debitCol && creditCol) {
        amount = type === 'expense' ? parseAmount(row[debitCol]) : parseAmount(row[creditCol]);
      } else if (amountCol) {
        amount = parseAmount(row[amountCol]);
      }

      if (amount <= 0) continue;

      const date = dateCol ? parseDate(row[dateCol]) : null;
      const description = descCol ? row[descCol] : '';
      const upiId = extractUpiFromDesc(description);
      const category = suggestCategory(description, description, upiId);
      const ref = refCol ? row[refCol] : null;

      results.push({
        amount,
        type,
        date: date || new Date().toISOString().slice(0, 10),
        description: description.trim(),
        upiId,
        personName: description.trim().slice(0, 40),
        category: category || null,
        refId: ref,
        source: 'csv',
        confidence: date ? 80 : 60,
      });
    }

    return {
      transactions: results,
      detected: {
        dateCol, amountCol, debitCol, creditCol, descCol, typeCol,
        totalRows: rows.length,
        parsedRows: results.length,
      },
      headers,
    };
  }

  return { transactions: [], error: `Unsupported file type: ${fileType}` };
}

// ── BANK OF INDIA STATEMENT PARSER ───────────────────────
// BOI statements have a specific format with fixed-width or CSV columns:
// Date | Narration | Chq/Ref No | Debit | Credit | Balance
export function parseBOIStatement(text) {
  // Try CSV format first
  const csvResult = parseTransactionFile(text, 'csv');
  if (csvResult.transactions.length > 0) return csvResult;

  // Try BOI fixed-width / tab-separated format
  const lines = text.split(/\r?\n/).filter(l => l.trim());
  const transactions = [];

  for (const line of lines) {
    // Skip header lines
    if (/date|narration|particulars|debit|credit|balance/i.test(line) && !/\d{2}[\/\-]\d{2}/.test(line)) continue;

    // Split by tabs or multiple spaces
    const parts = line.split(/\t+|\s{2,}/).map(p => p.trim()).filter(Boolean);
    if (parts.length < 3) continue;

    // Find date in parts
    let date = null;
    let dateIdx = -1;
    for (let i = 0; i < parts.length; i++) {
      const d = parseDate(parts[i]);
      if (d) { date = d; dateIdx = i; break; }
    }
    if (!date) continue;

    // Find amounts (look for numbers)
    const amounts = [];
    for (let i = 0; i < parts.length; i++) {
      if (i === dateIdx) continue;
      const num = parseAmount(parts[i]);
      if (num > 0) amounts.push({ idx: i, value: num });
    }

    if (amounts.length === 0) continue;

    // Description is usually the part after date and before amounts
    const descParts = parts.filter((_, i) => i !== dateIdx && !amounts.find(a => a.idx === i));
    const description = descParts.join(' ').trim();

    // If 2 amount columns: first is debit, second is credit (or check which is filled)
    let type = 'expense';
    let amount = amounts[0].value;

    if (amounts.length >= 2) {
      // Both present: larger amount index determines
      if (amounts[0].idx < amounts[1].idx) {
        // First col = debit, second = credit
        if (amounts[1].value > 0 && amounts[0].value === 0) {
          type = 'income';
          amount = amounts[1].value;
        }
      }
    }

    // Detect from description keywords
    if (/salary|credit|NEFT.*CR|deposit|refund/i.test(description)) type = 'income';

    const upiId = extractUpiFromDesc(description);
    const category = suggestCategory(description, description, upiId);

    transactions.push({
      amount,
      type,
      date,
      description,
      upiId,
      personName: description.slice(0, 40),
      category,
      source: 'boi_statement',
      confidence: 75,
    });
  }

  return { transactions, detected: { format: 'BOI fixed-width', totalRows: lines.length, parsedRows: transactions.length } };
}

// ── PHONEPE EXPORT PARSER ────────────────────────────────
// PhonePe transaction history export format
export function parsePhonePeExport(text) {
  const csvResult = parseTransactionFile(text, 'csv');

  // Post-process to set PhonePe-specific defaults
  csvResult.transactions = csvResult.transactions.map(t => ({
    ...t,
    source: 'phonepe_export',
    confidence: Math.min(95, t.confidence + 10),
  }));

  return csvResult;
}

// ── AUTO-DETECT FILE FORMAT ──────────────────────────────
export function autoDetectAndParse(text, fileName = '') {
  const lower = text.toLowerCase();
  const nameLower = fileName.toLowerCase();

  // PhonePe export
  if (nameLower.includes('phonepe') || lower.includes('phonepe') || lower.includes('merchant_transaction_id')) {
    return { ...parsePhonePeExport(text), format: 'PhonePe Export' };
  }

  // BOI statement
  if (nameLower.includes('boi') || nameLower.includes('bank_of_india') || lower.includes('bank of india') || lower.includes('boiind')) {
    return { ...parseBOIStatement(text), format: 'Bank of India Statement' };
  }

  // Generic CSV
  return { ...parseTransactionFile(text, 'csv'), format: 'CSV / Spreadsheet' };
}

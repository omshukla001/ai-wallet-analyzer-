// ─────────────────────────────────────────────────────────
// Transaction CSV export.
// RFC-4180 compliant: fields with commas, quotes, or newlines
// are wrapped in double quotes; internal quotes are doubled.
// ─────────────────────────────────────────────────────────

const COLUMNS = [
  { key: 'date',     label: 'Date' },
  { key: 'time',     label: 'Time' },
  { key: 'type',     label: 'Type' },
  { key: 'category', label: 'Category' },
  { key: 'amount',   label: 'Amount' },
  { key: 'note',     label: 'Note' },
];

function escapeField(v) {
  if (v === null || v === undefined) return '';
  const s = String(v);
  if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function transactionsToCSV(transactions, { columns = COLUMNS } = {}) {
  const header = columns.map(c => escapeField(c.label)).join(',');
  const rows = (transactions || []).map(t =>
    columns.map(c => escapeField(t[c.key])).join(',')
  );
  return [header, ...rows].join('\r\n');
}

// Parse a CSV back into transactions (used by tests + potential import).
export function parseCSV(text) {
  if (!text) return [];
  // Phase 1: split into row strings, newlines split only outside quoted fields.
  // CRITICAL: preserve quote characters here; actual field unescaping happens in phase 2.
  const lines = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      cur += ch;
      inQuotes = !inQuotes; // escaped "" toggles twice → net same state
    } else if (!inQuotes && (ch === '\n' || ch === '\r')) {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      lines.push(cur); cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.length > 0) lines.push(cur);

  const splitRow = (line) => {
    const out = [];
    let field = '';
    let inQ = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQ) {
        if (ch === '"' && line[i + 1] === '"') { field += '"'; i++; }
        else if (ch === '"') { inQ = false; }
        else { field += ch; }
      } else {
        if (ch === '"') inQ = true;
        else if (ch === ',') { out.push(field); field = ''; }
        else field += ch;
      }
    }
    out.push(field);
    return out;
  };

  if (lines.length === 0) return [];
  const header = splitRow(lines[0]).map(h => h.toLowerCase().trim());
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = splitRow(lines[i]);
    const row = {};
    for (let j = 0; j < header.length; j++) row[header[j]] = cells[j];
    if (row.amount) row.amount = parseFloat(row.amount);
    rows.push(row);
  }
  return rows;
}

// Share helper. On web, download via Blob; on native, use expo-sharing.
export async function shareTransactionsCSV(transactions, { filename } = {}) {
  const csv = transactionsToCSV(transactions);
  const name = filename || `paisa-export-${new Date().toISOString().slice(0, 10)}.csv`;

  // Detect platform without importing react-native at module load (for tests).
  let Platform;
  try { Platform = (await import('react-native')).Platform; } catch {}
  const isWeb = Platform ? Platform.OS === 'web' : typeof document !== 'undefined';

  if (isWeb) {
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return { ok: true, path: name };
  }

  // Native path — write to cache + share
  const FileSystem = (await import('expo-file-system')).default || await import('expo-file-system');
  const Sharing = (await import('expo-sharing')).default || await import('expo-sharing');
  const path = FileSystem.cacheDirectory + name;
  await FileSystem.writeAsStringAsync(path, csv, { encoding: FileSystem.EncodingType.UTF8 });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(path, { mimeType: 'text/csv', dialogTitle: 'Export transactions' });
  }
  return { ok: true, path };
}

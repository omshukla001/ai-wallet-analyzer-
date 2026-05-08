// ─────────────────────────────────────────────────────────
// Lightweight PDF text extractor (pure JS, no dependencies).
// Works for text-based PDFs with uncompressed content streams.
// For scanned or heavily-compressed PDFs, returns an error with
// guidance for the user to paste text manually.
// ─────────────────────────────────────────────────────────

export function extractTextFromPDF(input) {
  let raw;
  if (typeof input === 'string') {
    raw = input;
  } else if (input && typeof input.length === 'number') {
    raw = '';
    for (let i = 0; i < input.length; i++) raw += String.fromCharCode(input[i]);
  } else {
    return { text: '', error: 'Invalid PDF input' };
  }

  if (!raw.startsWith('%PDF-')) {
    return { text: '', error: 'File is not a valid PDF' };
  }

  const pieces = [];

  // (string) Tj  — standard text-show operator
  const tjRe = /\(((?:[^()\\]|\\[\s\S])*)\)\s*Tj/g;
  // [(s1)(s2)...] TJ — array of strings with kerning
  const tjArrRe = /\[([^\]]*)\]\s*TJ/g;
  // (string) '  or  (string) "  — text line operators
  const lineRe = /\(((?:[^()\\]|\\[\s\S])*)\)\s*['"]/g;
  const strRe = /\(((?:[^()\\]|\\[\s\S])*)\)/g;

  let m;
  while ((m = tjRe.exec(raw)) !== null) pieces.push(decodePDFString(m[1]));
  while ((m = lineRe.exec(raw)) !== null) pieces.push(decodePDFString(m[1]));
  while ((m = tjArrRe.exec(raw)) !== null) {
    let s;
    while ((s = strRe.exec(m[1])) !== null) pieces.push(decodePDFString(s[1]));
  }

  const text = pieces.join(' ').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/\s+/g, ' ').trim();

  if (!text) {
    const hasFlate = /\/FlateDecode/.test(raw);
    return {
      text: '',
      error: hasFlate
        ? 'PDF uses compressed streams. Open the PDF, copy the text, and paste it in the SMS tab instead.'
        : 'No readable text in this PDF (likely scanned). Copy the text manually and paste it in the SMS tab.',
    };
  }

  return { text };
}

function decodePDFString(s) {
  return s
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\b/g, '\b')
    .replace(/\\f/g, '\f')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\')
    .replace(/\\(\d{1,3})/g, (_, oct) => String.fromCharCode(parseInt(oct, 8)));
}

// Split a blob of text into candidate SMS lines.
// Collapses whitespace within each message but respects message boundaries
// (newlines, or "-BOI"/"-Bank of India" end markers).
export function splitIntoSMSLines(text) {
  if (!text) return [];
  const normalized = text
    .replace(/(-BOI|-Bank of India|-HDFC|-SBI|-ICICI)(\s+)/gi, '$1\n')
    .replace(/\r\n/g, '\n');
  return normalized.split(/\n+/).map(l => l.trim()).filter(l => l.length > 10);
}

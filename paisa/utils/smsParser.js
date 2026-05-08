// ─────────────────────────────────────────────────────────
// SMS & UPI TRANSACTION PARSER
// Optimised for: Bank of India (BOI) + PhonePe
// Also supports other major Indian banks.
// ─────────────────────────────────────────────────────────

// ── BANK OF INDIA (BOI) specific SMS patterns ───────────
// Real BOI SMS formats:
//   "Dear Customer, Rs.500.00 has been debited from your A/C XXXX1234 on 15-Apr-26 by UPI-ramesh@ybl Ref No 412345678901. Avl Bal Rs.15234.50 -Bank of India"
//   "Dear Customer, Rs.65000.00 has been credited to your A/C XXXX1234 on 01-Apr-26 by NEFT from ACME Corp Ref No 612345678901. Avl Bal Rs.80234.50 -Bank of India"
//   "Rs 350.00 debited from your A/c XX1234 on 15/04/26 to VPA ramesh@ybl (UPI Ref No 412345678901) -BOI"
//   "Dear Customer, your A/C XX1234 is debited by Rs.2300.00 on 15-04-2026 through UPI. VPA-swiggy@ybl. Ref No.412345678901. Bal:Rs.12934.50-Bank of India"
//   "UPI payment of Rs.180.00 from A/c XX1234 to merchant@ybl successful. Ref 812345678901 -BOI"

const BOI_PATTERNS = [
  // BOI real format: "Rs.65.00 debited A/cXX9119 and credited to JUSTVEND PRIVATE LIMITED via UPI Ref No 220781727119 on 27Mar26"
  {
    regex: /Rs\.?\s*([\d,]+\.?\d*)\s+debited\s+A\/[Cc]\s*\w+\s+and\s+credited\s+to\s+(.+?)\s+via\s+UPI\s+Ref\s+No\.?\s*(\w+)\s+on\s+(\S+)/i,
    type: 'expense',
    groups: { amount: 1, name: 2, refId: 3, date: 4 },
  },
  // BOI real format: "BOI UPI - Your account has been debited towards AWSIndia for 2.00 on 27/03/2026 (UPI Ref no 608679326441)"
  {
    regex: /(?:BOI\s*UPI\s*-\s*)?Your\s+account\s+has\s+been\s+debited\s+towards\s+(.+?)\s+for\s+([\d,]+\.?\d*)\s+on\s+(\S+)(?:\s*\(UPI\s+Ref\s+no\.?\s*(\w+)\))?/i,
    type: 'expense',
    groups: { name: 1, amount: 2, date: 3, refId: 4 },
  },
  // BOI real format: "BOI UPI -VPA om543shukla axl linked to Bank of India a/c X debited Rs.5,071.88 for collect req by godaddy.bdpg hdfcbank -Ref 103035997696"
  {
    regex: /BOI\s*UPI\s*-?\s*VPA\s+([a-zA-Z0-9._-]+(?:\s+\w+)?).*?a\/c\s*\w+\s+debited\s+Rs\.?\s*([\d,]+\.?\d*)\s+for\s+(?:collect\s+req\s+by\s+)?(.+?)(?:\s*-?Ref\s*(\w+))?$/i,
    type: 'expense',
    groups: { upiId: 1, amount: 2, name: 3, refId: 4 },
  },
  // BOI: "Rs.500.00 has been debited from your A/C XXXX1234 ... by UPI-ramesh@ybl"
  {
    regex: /Rs\.?\s*([\d,]+\.?\d*)\s*(?:has been|is)\s*debited\s*from\s*(?:your\s*)?A\/[Cc]\s*\w+\s*on\s*(\S+)\s*(?:by|through)\s*(?:UPI[-\s]*)?(?:to\s*VPA\s*)?([a-zA-Z0-9._-]+@[a-zA-Z]+)?/i,
    type: 'expense',
    groups: { amount: 1, date: 2, upiId: 3 },
  },
  // BOI: "your A/C XX1234 is debited by Rs.2300.00 ... through UPI. VPA-swiggy@ybl"
  {
    regex: /A\/[Cc]\s*\w+\s*is\s*debited\s*(?:by\s*)?Rs\.?\s*([\d,]+\.?\d*)\s*on\s*(\S+)\s*(?:through|by|via)\s*UPI.*?VPA[-:\s]*([a-zA-Z0-9._-]+@[a-zA-Z]+)?/i,
    type: 'expense',
    groups: { amount: 1, date: 2, upiId: 3 },
  },
  // BOI: "Rs.65000.00 has been credited to your A/C ... by NEFT from ACME Corp"
  {
    regex: /Rs\.?\s*([\d,]+\.?\d*)\s*(?:has been|is)\s*credited\s*to\s*(?:your\s*)?A\/[Cc]\s*\w+\s*on\s*(\S+)\s*(?:by|through|from)\s*(?:UPI|NEFT|IMPS|RTGS)?\s*(?:from\s+)?([A-Za-z\s.]+?)(?:\s*Ref|\s*-|\s*Avl|\s*Bal|$)/i,
    type: 'income',
    groups: { amount: 1, date: 2, name: 3 },
  },
  // BOI: "Rs.X credited to A/cY from Z" (real credit format, mirror of the new debit one)
  {
    regex: /Rs\.?\s*([\d,]+\.?\d*)\s+credited\s+(?:to\s+)?A\/[Cc]\s*\w+\s+(?:from|by)\s+(.+?)(?:\s+via|\s+Ref|\s+on|\s*-|$)/i,
    type: 'income',
    groups: { amount: 1, name: 2 },
  },
  // BOI: "UPI payment of Rs.180.00 from A/c XX1234 to merchant@ybl"
  {
    regex: /UPI\s*payment\s*of\s*Rs\.?\s*([\d,]+\.?\d*)\s*from\s*A\/[Cc]\s*\w+\s*to\s*([a-zA-Z0-9._-]+@[a-zA-Z]+)/i,
    type: 'expense',
    groups: { amount: 1, upiId: 2 },
  },
  // BOI: "Rs 350.00 debited from your A/c XX1234 ... to VPA ramesh@ybl"
  {
    regex: /Rs\.?\s*([\d,]+\.?\d*)\s*debited\s*from\s*(?:your\s*)?A\/[Cc]\s*\w+\s*on\s*(\S+)\s*to\s*VPA\s*([a-zA-Z0-9._-]+@[a-zA-Z]+)/i,
    type: 'expense',
    groups: { amount: 1, date: 2, upiId: 3 },
  },
];

// ── PHONEPE specific patterns ───────────────────────────
// Real PhonePe notification/SMS formats:
//   "Paid Rs.350 to Ramesh Kumar on PhonePe. UPI Ref No: 412345678901"
//   "Sent Rs.1,200 to ramesh@ybl from your BOI account"
//   "Received Rs.5,000 from Priya Gupta on PhonePe"
//   "Payment of Rs.250 to Swiggy was successful on PhonePe. UPI: swiggy@ybl Ref: 512345678901"
//   "Rs.450 paid to DMart via PhonePe from BOI A/c XX1234. Ref 612345678901"
//   "PhonePe: Money sent! Rs.800 to rahul@ybl"
//   "PhonePe: Rs.2,000 received from salary@okboi"

const PHONEPE_PATTERNS = [
  // "Paid Rs.350 to Ramesh Kumar on PhonePe"
  {
    regex: /Paid\s+Rs\.?\s*([\d,]+\.?\d*)\s+to\s+(.+?)(?:\s+on\s+PhonePe|\s+via\s+PhonePe|\s+from\s+|\.\s*UPI|\.|$)/i,
    type: 'expense',
    groups: { amount: 1, name: 2 },
  },
  // "Sent Rs.1,200 to ramesh@ybl"
  {
    regex: /Sent\s+Rs\.?\s*([\d,]+\.?\d*)\s+to\s+([a-zA-Z0-9._-]+@[a-zA-Z]+|[A-Z][a-zA-Z\s.]+?)(?:\s+from|\s+on|\.|$)/i,
    type: 'expense',
    groups: { amount: 1, nameOrUpi: 2 },
  },
  // "Received Rs.5,000 from Priya Gupta"
  {
    regex: /Received\s+Rs\.?\s*([\d,]+\.?\d*)\s+from\s+([a-zA-Z0-9._-]+@[a-zA-Z]+|[A-Z][a-zA-Z\s.]+?)(?:\s+on|\s+via|\.|$)/i,
    type: 'income',
    groups: { amount: 1, nameOrUpi: 2 },
  },
  // "Payment of Rs.250 to Swiggy was successful"
  {
    regex: /Payment\s+of\s+Rs\.?\s*([\d,]+\.?\d*)\s+(?:to|at)\s+(.+?)(?:\s+was|\s+successful|\s+completed|\.\s*UPI|\.|$)/i,
    type: 'expense',
    groups: { amount: 1, name: 2 },
  },
  // "Rs.450 paid to DMart via PhonePe"
  {
    regex: /Rs\.?\s*([\d,]+\.?\d*)\s+paid\s+to\s+(.+?)(?:\s+via|\s+on|\s+from|\.|$)/i,
    type: 'expense',
    groups: { amount: 1, name: 2 },
  },
  // "PhonePe: Money sent! Rs.800 to rahul@ybl"
  {
    regex: /PhonePe.*?Rs\.?\s*([\d,]+\.?\d*)\s+to\s+([a-zA-Z0-9._-]+@[a-zA-Z]+|[A-Z][a-zA-Z\s.]+?)(?:\s|$)/i,
    type: 'expense',
    groups: { amount: 1, nameOrUpi: 2 },
  },
  // "PhonePe: Rs.2,000 received from salary@okboi"
  {
    regex: /PhonePe.*?Rs\.?\s*([\d,]+\.?\d*)\s+received\s+from\s+([a-zA-Z0-9._-]+@[a-zA-Z]+|[A-Z][a-zA-Z\s.]+?)(?:\s|$)/i,
    type: 'income',
    groups: { amount: 1, nameOrUpi: 2 },
  },
];

// ── Generic bank patterns (fallback for other banks) ────
const GENERIC_BANK_PATTERNS = [
  // "Rs 2,500.00 debited from a/c" or "Rs.75,000 credited to a/c" (HDFC, SBI, etc.)
  {
    regex: /Rs\.?\s*([\d,]+\.?\d*)\s*(?:debited|deducted)\s*(?:from|for)\s*(?:your\s*)?a\/c/i,
    type: 'expense',
  },
  {
    regex: /Rs\.?\s*([\d,]+\.?\d*)\s*(?:credited|deposited)\s*(?:to|in)\s*(?:your\s*)?(?:SBI\s*)?a\/c/i,
    type: 'income',
  },
  {
    regex: /(?:debited|spent|paid|deducted|withdrawn)\s*(?:by|for|with|of|Rs\.?|INR|₹)?\s*(?:Rs\.?|INR|₹)?\s*([\d,]+\.?\d*)/i,
    type: 'expense',
  },
  {
    regex: /(?:Rs\.?|INR|₹)\s*([\d,]+\.?\d*)\s*(?:has been|was|is)\s*(?:debited|deducted|spent)/i,
    type: 'expense',
  },
  {
    regex: /(?:credited|received|deposited|refund)\s*(?:by|with|of|Rs\.?|INR|₹)?\s*(?:Rs\.?|INR|₹)?\s*([\d,]+\.?\d*)/i,
    type: 'income',
  },
  {
    regex: /(?:Rs\.?|INR|₹)\s*([\d,]+\.?\d*)\s*(?:has been|was|is)\s*(?:credited|received|deposited)/i,
    type: 'income',
  },
];

// UPI ID extraction
const UPI_PATTERNS = [
  /(?:to|from|UPI[-\s]*(?:ID)?[:\s]*|VPA[-:\s]*)\s*([a-zA-Z0-9._-]+@[a-zA-Z]+)/i,
  /([a-zA-Z0-9._-]+@(?:ybl|paytm|oksbi|okaxis|okicici|okhdfcbank|okboi|upi|apl|ibl|axl|sbi|icici|hdfc|kotak|airtel|phonepe|boi))/i,
];

// Person/merchant name extraction
const NAME_PATTERNS = [
  /(?:to|from|paid to|sent to|received from|transferred to)\s+([A-Z][a-zA-Z\s.]+?)(?:\s+(?:on|at|via|UPI|A\/[Cc]|Ref|txn|NEFT|IMPS|RTGS|PhonePe|was|from|Avl))/i,
  /(?:to|from)\s+([A-Z][a-zA-Z\s.]{2,25})(?:\s|$)/i,
  /(?:at|@)\s+([A-Z][a-zA-Z\s.&]+?)(?:\s+(?:on|Ref|txn))/i,
];

// Reference ID
const REF_PATTERNS = [
  /(?:Ref\.?\s*(?:No\.?|#)?|UPI\s*Ref(?:\s*No)?|txn\s*(?:no|id|#)?|Transaction\s*ID)[:\s]*([A-Za-z0-9]+)/i,
  /(\d{12,})/,
];

// Date
const DATE_PATTERNS = [
  /(\d{1,2}[-\/]\d{1,2}[-\/]\d{2,4})/,
  /(\d{1,2}[-\s](?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[-\s]\d{2,4})/i,
];

// Time patterns — try strictest first. Extract HH:MM or HH:MM:SS, 24h or 12h with AM/PM.
const TIME_PATTERNS = [
  // "at 14:30:15" or "at 2:30 PM" or "at 14:30"
  /(?:at|@)\s*(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM|am|pm)?/,
  // "14:30:15" or "14:30" standalone within a message (avoid catching money-like "7.00")
  /\b(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM|am|pm)\b/,
  // "14:30 hrs"
  /\b(\d{1,2}):(\d{2})(?::(\d{2}))?\s*hrs?\b/i,
  // Loose fallback — any HH:MM near the date
  /\b(\d{1,2}):(\d{2})(?::(\d{2}))?\b(?!\s*(?:ref|no|%|digits))/i,
];

// Normalise a match into HH:MM:SS (24-hour). Returns null if invalid.
function normaliseTime(h, m, s, meridiem) {
  let H = parseInt(h, 10);
  const M = parseInt(m, 10);
  const S = s ? parseInt(s, 10) : 0;
  if (!Number.isFinite(H) || !Number.isFinite(M) || !Number.isFinite(S)) return null;
  if (M < 0 || M > 59 || S < 0 || S > 59) return null;
  if (H < 0 || H > 23) {
    if (H === 24 && M === 0 && S === 0) { H = 0; } else return null;
  }
  if (meridiem) {
    const pm = /^p/i.test(meridiem);
    if (H < 1 || H > 12) return null;
    if (pm && H < 12) H += 12;
    if (!pm && H === 12) H = 0;
  }
  const pad = n => String(n).padStart(2, '0');
  return `${pad(H)}:${pad(M)}:${pad(S)}`;
}

// Bank sender ID mapping (expanded BOI variants)
const BANK_SENDERS = {
  'BOIIND': 'Bank of India',
  'BOI':    'Bank of India',
  'BKOFIN': 'Bank of India',
  'BANKOI': 'Bank of India',
  'BK-BOI': 'Bank of India',
  'HDFCBK': 'HDFC Bank',
  'SBIINB': 'SBI',
  'ICICIB': 'ICICI Bank',
  'AXISBK': 'Axis Bank',
  'KOTAKB': 'Kotak',
  'YESBNK': 'Yes Bank',
  'PNBSMS': 'PNB',
  'IDFCFB': 'IDFC First',
  'CANBNK': 'Canara Bank',
  'INDBNK': 'Indian Bank',
  'UCOBNK': 'UCO Bank',
  'CENTBK': 'Central Bank',
  'PAYTM':  'Paytm',
  'PHONEPE': 'PhonePe',
  'PHNEPE':  'PhonePe',
  'PhonePe': 'PhonePe',
  'GPAY':   'Google Pay',
};

// Precompiled regex constants used on the hot path.
const HAS_DIGIT = /\d/;
const AC_PATTERN = /A\/[Cc]\s*\w+/;

function isUpiId(str) {
  return str && /@/.test(str) && /^[a-zA-Z0-9._-]+@[a-zA-Z]+$/.test(str.trim());
}

// Indian SMS sender IDs look like "JD-BOIIND-S", "VM-PHONEPE-T", "AX-HDFCBK-S" etc.
// The first 2 chars are telecom prefix, the middle part is the actual sender code,
// the trailing -S/-T/-P is the route (service/transactional/promo).
// This helper recognises any bank-code in the middle regardless of prefix/suffix.
const BANK_SENDER_CODES = Object.keys(BANK_SENDERS);

export function isBankSender(sender) {
  if (!sender) return false;
  const s = String(sender).toUpperCase();
  return BANK_SENDER_CODES.some(code => s.includes(code.toUpperCase()));
}

// Does the body look like a bank/payment message (has currency + amount) ?
export function hasCurrencyAmount(body) {
  if (!body) return false;
  return /(?:Rs\.?|INR|₹)\s*[\d,]+\.?\d*/i.test(body) ||
    /\b[\d,]+\.\d{1,2}\b/.test(body);
}

// Banking verbs that mark a transactional (not promotional / not OTP) message.
const TXN_VERBS = /\b(debited|credited|paid|received|spent|transferred|sent|withdrawn|deducted|UPI|NEFT|IMPS|RTGS|VPA)\b/i;
// Obvious non-transactional messages — reject even when sender matches.
const PROMO_SIGNALS = /\b(OTP|one[- ]time password|statement is ready|happy new year|offer|cashback.*off|sale|discount|expires|apply now|click here|log ?in to view|Wishes you|win|lucky)\b/i;

// A message is a "bank candidate" if sender is a known bank ID with a
// transactional verb + digit, or body has currency + transactional verb.
export function isBankMessage(sender, body) {
  if (!body) return false;
  if (PROMO_SIGNALS.test(body)) return false;
  const bodyHasVerb = TXN_VERBS.test(body);
  const bodyHasDigit = /\d/.test(body);
  if (isBankSender(sender) && bodyHasVerb && bodyHasDigit) return true;
  if (hasCurrencyAmount(body) && bodyHasVerb) return true;
  return false;
}

// Pre-built uppercase keys for fast sender matching (avoid per-call toUpperCase on constants).
const BANK_SENDER_ENTRIES = Object.entries(BANK_SENDERS).map(([code, name]) => [code.toUpperCase(), name]);

export function parseSMS(message, sender = '') {
  if (!message) return null;
  // Fast bail: no digits → not a transaction, skip 25+ regex evaluations.
  if (!HAS_DIGIT.test(message)) return null;

  const result = {
    amount: null,
    type: null,
    upiId: null,
    personName: null,
    bank: null,
    refId: null,
    date: null,
    time: null,
    rawMessage: message,
    source: 'sms',
    confidence: 0,
  };

  // Cheap-case pre-checks using indexOf (avoid regex for yes/no questions).
  const msgUpper = message.toUpperCase();
  const senderUpper = sender ? String(sender).toUpperCase() : '';

  // Detect bank from sender (includes() is faster than regex for literal matches).
  for (let i = 0; i < BANK_SENDER_ENTRIES.length; i++) {
    if (senderUpper.indexOf(BANK_SENDER_ENTRIES[i][0]) !== -1) {
      result.bank = BANK_SENDER_ENTRIES[i][1];
      break;
    }
  }
  // Also detect bank from message body
  if (!result.bank) {
    if (msgUpper.indexOf('BOI') !== -1 || msgUpper.indexOf('BANK OF INDIA') !== -1) result.bank = 'Bank of India';
    else if (msgUpper.indexOf('PHONEPE') !== -1) result.bank = 'PhonePe';
  }

  const isBOI = result.bank === 'Bank of India';
  const isPhonePe = result.bank === 'PhonePe' ||
    msgUpper.indexOf('PHONEPE') !== -1 ||
    senderUpper.indexOf('PHONPE') !== -1 ||
    senderUpper.indexOf('PHONEPE') !== -1;

  // Cheap hint: does the body contain any PhonePe-style transactional verb?
  const maybePhonePe = isPhonePe ||
    (msgUpper.indexOf('PAID') !== -1 || msgUpper.indexOf('SENT') !== -1 ||
     msgUpper.indexOf('RECEIVED') !== -1 || msgUpper.indexOf('PAYMENT') !== -1);

  // ── TRY PHONEPE PATTERNS FIRST ─────────────────────────
  if (maybePhonePe) {
    for (const pattern of PHONEPE_PATTERNS) {
      const match = message.match(pattern.regex);
      if (match) {
        result.amount = parseFloat(match[pattern.groups.amount].replace(/,/g, ''));
        result.type = pattern.type;
        result.source = 'phonepe';
        result.confidence = 92;

        // Handle nameOrUpi (could be UPI ID or person name)
        const extracted = match[pattern.groups.nameOrUpi || pattern.groups.name];
        if (extracted) {
          const cleaned = extracted.trim();
          if (isUpiId(cleaned)) {
            result.upiId = cleaned.toLowerCase();
          } else {
            result.personName = cleaned;
          }
        }
        break;
      }
    }
  }

  // ── TRY BOI PATTERNS ───────────────────────────────────
  // Gate with a cheap indexOf first, only fall back to the A/c regex if needed.
  const maybeBOI = isBOI || msgUpper.indexOf('A/C') !== -1 || AC_PATTERN.test(message);
  if (!result.amount && maybeBOI) {
    for (const pattern of BOI_PATTERNS) {
      const match = message.match(pattern.regex);
      if (match) {
        result.amount = parseFloat(match[pattern.groups.amount].replace(/,/g, ''));
        result.type = pattern.type;
        result.source = 'boi';
        result.confidence = 88;

        if (pattern.groups.upiId && match[pattern.groups.upiId]) {
          result.upiId = match[pattern.groups.upiId].toLowerCase();
        }
        if (pattern.groups.date && match[pattern.groups.date]) {
          result.date = match[pattern.groups.date];
        }
        if (pattern.groups.name && match[pattern.groups.name]) {
          result.personName = match[pattern.groups.name].trim();
        }
        if (pattern.groups.refId && match[pattern.groups.refId]) {
          result.refId = match[pattern.groups.refId];
        }
        break;
      }
    }
  }

  // ── TRY GENERIC PATTERNS (other banks) ─────────────────
  if (!result.amount) {
    for (const pattern of GENERIC_BANK_PATTERNS) {
      const match = message.match(pattern.regex);
      if (match) {
        result.amount = parseFloat(match[1].replace(/,/g, ''));
        result.type = pattern.type;
        result.confidence = 70;
        break;
      }
    }
  }

  // No amount = not a transaction
  if (!result.amount || result.amount <= 0) return null;

  // Clean trailing punctuation from captured fields
  if (result.date) result.date = result.date.replace(/[.,;:]+$/, '');
  if (result.personName) result.personName = result.personName.replace(/[.,;:]+$/, '').trim();
  if (result.refId) result.refId = result.refId.replace(/[^\w]+$/, '');

  // ── EXTRACT UPI ID (if not already found) ──────────────
  if (!result.upiId) {
    for (const pattern of UPI_PATTERNS) {
      const match = message.match(pattern);
      if (match) {
        result.upiId = match[1].toLowerCase();
        result.confidence = Math.min(96, result.confidence + 8);
        break;
      }
    }
  }

  // ── EXTRACT PERSON NAME (if not already found) ─────────
  if (!result.personName) {
    for (const pattern of NAME_PATTERNS) {
      const match = message.match(pattern);
      if (match) {
        const name = match[1].trim().replace(/\s+/g, ' ');
        if (name.length > 2 && name.length < 40 && !/^(your|the|a|an|my|is|was|has|been|from|dear|customer)$/i.test(name) && !/^(your|the|a|an|my|dear)\s/i.test(name)) {
          result.personName = name;
          result.confidence = Math.min(96, result.confidence + 4);
          break;
        }
      }
    }
  }

  // ── EXTRACT REF ID ─────────────────────────────────────
  for (const pattern of REF_PATTERNS) {
    const match = message.match(pattern);
    if (match) {
      result.refId = match[1];
      break;
    }
  }

  // ── EXTRACT DATE (if not already found) ────────────────
  if (!result.date) {
    for (const pattern of DATE_PATTERNS) {
      const match = message.match(pattern);
      if (match) {
        result.date = match[1];
        break;
      }
    }
  }

  // ── EXTRACT TIME (optional — many BOI SMS have none) ───
  for (const pattern of TIME_PATTERNS) {
    const match = message.match(pattern);
    if (match) {
      const t = normaliseTime(match[1], match[2], match[3], match[4]);
      if (t) { result.time = t; break; }
    }
  }

  // ── EXTRACT AVAILABLE BALANCE ──────────────────────────
  const balMatch = message.match(/(?:Avl\.?\s*Bal\.?|Bal(?:ance)?)[:\s]*Rs\.?\s*([\d,]+\.?\d*)/i);
  if (balMatch) {
    result.availableBalance = parseFloat(balMatch[1].replace(/,/g, ''));
  }

  return result;
}

export function parseMultipleSMS(messages) {
  return messages
    .map(msg => parseSMS(msg.body || msg.message || msg, msg.sender || msg.address || ''))
    .filter(result => result !== null && result.amount > 0)
    .sort((a, b) => b.confidence - a.confidence);
}

// ── SAMPLE MESSAGES (Bank of India + PhonePe focused) ────
export const SAMPLE_MESSAGES = [
  // Bank of India SMS
  { body: 'Dear Customer, Rs.350.00 has been debited from your A/C XXXX5678 on 15-Apr-26 by UPI-ramesh.kumar@ybl Ref No 412345678901. Avl Bal Rs.14,650.00 -Bank of India', sender: 'BOIIND' },
  { body: 'Dear Customer, Rs.65,000.00 has been credited to your A/C XXXX5678 on 01-Apr-26 by NEFT from Acme Technologies Pvt Ltd Ref No 612345678901. Avl Bal Rs.79,650.00 -Bank of India', sender: 'BOIIND' },
  { body: 'Dear Customer, your A/C XX5678 is debited by Rs.2,200.00 on 03-04-2026 through UPI. VPA-bescom.bill@ybl. Ref No.712345678901. Bal:Rs.77,450.00-Bank of India', sender: 'BOI' },
  { body: 'Rs 15,000.00 debited from your A/c XX5678 on 01/04/26 to VPA landlord.hsr@oksbi (UPI Ref No 812345678901) -BOI', sender: 'BOIIND' },
  { body: 'UPI payment of Rs.1,800.00 from A/c XX5678 to hpcl.petrol@ybl successful. Ref 912345678901 -BOI', sender: 'BOI' },

  // PhonePe transactions
  { body: 'Paid Rs.280 to Swiggy Delivery on PhonePe. UPI Ref No: 112345678901', sender: 'PHONEPE' },
  { body: 'Sent Rs.450 to Rahul Sharma on PhonePe. UPI: rahul99@ybl', sender: 'PHONEPE' },
  { body: 'Received Rs.5,000 from Priya Gupta on PhonePe. UPI: priya.g@paytm', sender: 'PHONEPE' },
  { body: 'Payment of Rs.850 to DMart Koramangala was successful on PhonePe. UPI: dmart.kora@ybl Ref: 212345678901', sender: 'PHONEPE' },
  { body: 'Rs.180 paid to Uber India via PhonePe from BOI A/c XX5678. Ref 312345678901', sender: 'PHONEPE' },
  { body: 'Paid Rs.499 to Netflix on PhonePe. UPI Ref No: 412345678902', sender: 'PHONEPE' },
  { body: 'Paid Rs.1,200 to Cult.fit Gym on PhonePe. UPI: cultfit@ybl Ref: 512345678902', sender: 'PHONEPE' },
  { body: 'Sent Rs.3,200 to BigBasket on PhonePe from BOI account. UPI: bigbasket@ybl', sender: 'PHONEPE' },
];

// ── EXTENDED DEMO MESSAGES (multi-bank + edge cases) ─────
export const EXTENDED_DEMO_MESSAGES = [
  // HDFC Bank
  { body: 'HDFC Bank: Rs 2,500.00 debited from a/c **1234 on 10-04-26 to VPA merchant@ybl (UPI Ref No 523456789012). Avl bal: Rs 45,320.50', sender: 'HDFCBK', expect: { amount: 2500, type: 'expense' } },
  { body: 'HDFC Bank: Rs 75,000.00 credited to a/c **1234 on 01-04-26. NEFT from ABC Corp Ltd. Avl bal: Rs 1,20,320.50', sender: 'HDFCBK', expect: { amount: 75000, type: 'income' } },

  // SBI
  { body: 'Your a/c X1234 is debited by Rs.1,450.00 on 08Apr26 trf to VPA zomato@paytm (UPI Ref No 623456789012)', sender: 'SBIINB', expect: { amount: 1450, type: 'expense' } },
  { body: 'Rs.12,000.00 credited to your SBI a/c X1234 on 05-Apr-2026 by NEFT from Freelance Client. Ref No 723456789012', sender: 'SBIINB', expect: { amount: 12000, type: 'income' } },

  // ICICI Bank
  { body: 'ICICI Bank Acct XX567 debited for Rs 890.00 on 12-Apr-26. UPI to uber@ybl. Txn# 823456789012.', sender: 'ICICIB', expect: { amount: 890, type: 'expense' } },

  // Google Pay
  { body: 'Paid Rs.320 to Chai Point on Google Pay. UPI: chaipoint@okaxis. Txn ID: 923456789012', sender: 'GPAY', expect: { amount: 320, type: 'expense' } },
  { body: 'Received Rs.1,500 from Amit Kumar on Google Pay. UPI Ref: 023456789012', sender: 'GPAY', expect: { amount: 1500, type: 'income' } },

  // Edge cases
  { body: 'Dear Customer, Rs.99.00 has been debited from your A/C XXXX5678 on 16-Apr-26 by UPI-paytm@paytm Ref No 112345678999. Avl Bal Rs.14,551.00 -Bank of India', sender: 'BOIIND', expect: { amount: 99, type: 'expense' } },
  { body: 'Paid Rs.15,999 to Flipkart on PhonePe. UPI: flipkart@ybl Ref: 212345678999', sender: 'PHONEPE', expect: { amount: 15999, type: 'expense' } },
  { body: 'PhonePe: Rs.25,000 received from Dad on PhonePe', sender: 'PHONEPE', expect: { amount: 25000, type: 'income' } },

  // Non-transaction messages (should return null)
  { body: 'Dear Customer, your BOI credit card statement is ready. Log in to view.', sender: 'BOIIND', expect: null },
  { body: 'Your OTP for PhonePe is 834521. Valid for 5 mins.', sender: 'PHONEPE', expect: null },
  { body: 'HDFC Bank wishes you a Happy New Year! Enjoy cashback offers this festive season.', sender: 'HDFCBK', expect: null },

  // ── Real BOI SMS formats from user's inbox ────────────────
  { body: 'Rs.65.00 debited A/cXX9119 and credited to JUSTVEND PRIVATE LIMITED via UPI Ref No 220781727119 on 27Mar26. Call 18001031906, if not done by you. -BOI', sender: 'BOIIND', expect: { amount: 65, type: 'expense' } },
  { body: 'Rs.2,354.00 debited A/cXX9119 and credited to BLINKIT via UPI Ref No 609324870470 on 03Apr26. Call 18001031906, if not done by you. -BOI', sender: 'BOIIND', expect: { amount: 2354, type: 'expense' } },
  { body: 'Rs.551.85 debited A/cXX9119 and credited to XpressBees via UPI Ref No 848363373798 on 08Apr26. Call 18001031906, if not done by you. -BOI', sender: 'BOIIND', expect: { amount: 551.85, type: 'expense' } },
  { body: 'BOI UPI - Your account has been debited towards AWSIndia for 2.00 on 27/03/2026 (UPI Ref no 608679326441).', sender: 'BOIIND', expect: { amount: 2, type: 'expense' } },
  { body: 'BOI UPI -VPA om543shukla axl linked to Bank of India a/c XXXXXXXXXXX9119 debited Rs.5,071.88 for collect req by godaddy.bdpg hdfcbank -Ref 103035997696', sender: 'BOIIND', expect: { amount: 5071.88, type: 'expense' } },
];

// ── PARSER TEST SUITE ────────────────────────────────────
// Runs all demo messages through the parser and validates results
export function runParserTests() {
  const allMessages = [
    ...SAMPLE_MESSAGES.map((m, i) => ({ ...m, id: `sample-${i}`, group: 'Sample (BOI + PhonePe)' })),
    ...EXTENDED_DEMO_MESSAGES.map((m, i) => ({ ...m, id: `extended-${i}`, group: 'Extended (Multi-bank)' })),
  ];

  const results = [];
  let passed = 0;
  let failed = 0;
  let totalTime = 0;

  for (const msg of allMessages) {
    const start = Date.now();
    const parsed = parseSMS(msg.body, msg.sender);
    const elapsed = Date.now() - start;
    totalTime += elapsed;

    const test = {
      id: msg.id,
      group: msg.group,
      body: msg.body.slice(0, 80) + (msg.body.length > 80 ? '...' : ''),
      sender: msg.sender,
      parseTimeMs: elapsed,
      parsed,
      checks: [],
      pass: true,
    };

    // Check: was it parsed?
    if (msg.expect === null) {
      // Should NOT parse
      if (parsed === null) {
        test.checks.push({ field: 'rejected', pass: true, detail: 'Correctly ignored non-transaction' });
        passed++;
      } else {
        test.checks.push({ field: 'rejected', pass: false, detail: `Should be null, got amount=${parsed.amount}` });
        test.pass = false;
        failed++;
      }
    } else if (msg.expect) {
      // Has explicit expectations
      if (!parsed) {
        test.checks.push({ field: 'parsed', pass: false, detail: 'Failed to parse (returned null)' });
        test.pass = false;
        failed++;
      } else {
        let allGood = true;
        if (msg.expect.amount !== undefined) {
          const ok = parsed.amount === msg.expect.amount;
          test.checks.push({ field: 'amount', pass: ok, detail: ok ? `${parsed.amount}` : `Expected ${msg.expect.amount}, got ${parsed.amount}` });
          if (!ok) allGood = false;
        }
        if (msg.expect.type) {
          const ok = parsed.type === msg.expect.type;
          test.checks.push({ field: 'type', pass: ok, detail: ok ? parsed.type : `Expected ${msg.expect.type}, got ${parsed.type}` });
          if (!ok) allGood = false;
        }
        if (allGood) passed++; else { failed++; test.pass = false; }
      }
    } else {
      // No explicit expect — just check it parsed something
      if (parsed && parsed.amount > 0) {
        test.checks.push({ field: 'parsed', pass: true, detail: `Detected ${parsed.type} of ${parsed.amount}` });
        passed++;
      } else {
        test.checks.push({ field: 'parsed', pass: false, detail: 'Failed to parse' });
        test.pass = false;
        failed++;
      }
    }

    // Extra info about what was extracted
    if (parsed) {
      test.extracted = {
        amount: parsed.amount,
        type: parsed.type,
        bank: parsed.bank,
        upiId: parsed.upiId,
        personName: parsed.personName,
        date: parsed.date,
        refId: parsed.refId,
        confidence: parsed.confidence,
        source: parsed.source,
        balance: parsed.availableBalance,
      };
    }

    results.push(test);
  }

  return {
    total: allMessages.length,
    passed,
    failed,
    totalTimeMs: totalTime,
    avgTimeMs: Math.round(totalTime / allMessages.length),
    results,
    timestamp: new Date().toISOString(),
  };
}

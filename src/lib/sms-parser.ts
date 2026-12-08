export interface ParsedSmsEntry {
  txnCode: string;
  amount: number;
  phone: string;
  senderName: string;
  rawLine: string;
  mentionsTillOrName: boolean;
}

const MPESA_CODE_REGEX = /\b([A-Z0-9]{10})\b/g;
const AMOUNT_REGEX = /(?:Ksh|KSh|KES)\.?\s*([\d,]+(?:\.\d{1,2})?)/i;
const PHONE_REGEX = /(?:\+?254|0)(?:7|1)\d{8}/g;

const NON_TXN_WORDS = new Set([
  "CONFIRMED",
  "TRANSACTION",
  "EQUITYBANK",
  "ENTERPRISE",
  "ENTERPRISES",
  "BENOMENTER",
  "MPESABUYGO",
  "SAFARIHOME",
]);

function looksLikeMpesaCode(token: string): boolean {
  if (token.length !== 10) return false;
  if (NON_TXN_WORDS.has(token)) return false;
  // Kenyan M-Pesa codes contain both letters and digits (e.g., UBJ4K9M2P1 or SBL82K91QX)
  const hasLetter = /[A-Z]/.test(token);
  const hasDigit = /\d/.test(token);
  return hasLetter && hasDigit;
}

export function parseSingleSms(text: string): ParsedSmsEntry | null {
  const cleaned = text.trim();
  if (!cleaned) return null;

  const upper = cleaned.toUpperCase();
  const codes = Array.from(upper.matchAll(MPESA_CODE_REGEX))
    .map((m) => m[1])
    .filter(looksLikeMpesaCode);

  const txnCode = codes[0] || "";
  if (!txnCode) return null;

  const amountMatch = cleaned.match(AMOUNT_REGEX);
  const amount = amountMatch
    ? Math.round(Number(amountMatch[1].replace(/,/g, "")))
    : 0;

  const phoneMatches = cleaned.match(PHONE_REGEX) || [];
  const phone = phoneMatches[0] || "";

  let senderName = "";
  const fromMatch = cleaned.match(
    /(?:received from|from|paid by)\s+([A-Z][A-Za-z\s.'-]{2,40}?)(?:\s+0\d|\s+\+?254|\s+on\s|\s+at\s|\.|$)/i
  );
  if (fromMatch?.[1]) {
    senderName = fromMatch[1].trim();
  }

  const mentionsTillOrName =
    upper.includes("9597373") || upper.includes("BEAVON ATAMBO");

  return {
    txnCode,
    amount,
    phone,
    senderName,
    rawLine: cleaned,
    mentionsTillOrName,
  };
}

export function parseBulkSmsMessages(rawText: string): ParsedSmsEntry[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  // Split by newlines or clear Confirmed boundaries when user pastes multiple SMS together
  const chunks = trimmed
    .split(/\n{2,}|(?=^[A-Z0-9]{10}\s+Confirmed)/gim)
    .flatMap((block) => block.split(/\n/))
    .map((s) => s.trim())
    .filter(Boolean);

  // Also try grouping multi-line SMS if single lines don't carry both code and amount
  const results: ParsedSmsEntry[] = [];
  const seen = new Set<string>();

  // First try splitting on M-Pesa confirmation prefixes
  const smartChunks = trimmed.split(/(?=\b[A-Z0-9]{10}\b\s*(?:Confirmed|confirmed))/g);
  const candidateBlocks = smartChunks.length > 1 ? smartChunks : chunks;

  for (const block of candidateBlocks) {
    const parsed = parseSingleSms(block);
    if (parsed && !seen.has(parsed.txnCode)) {
      seen.add(parsed.txnCode);
      results.push(parsed);
    }
  }

  // Fallback: if nothing parsed cleanly per chunk, parse the entire blob once
  if (results.length === 0) {
    const whole = parseSingleSms(trimmed);
    if (whole) results.push(whole);
  }

  return results;
}

export function normalizeKenyanLast9(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 9 ? digits.slice(-9) : digits;
}

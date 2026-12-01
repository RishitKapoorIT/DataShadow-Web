import crypto from 'node:crypto';

const TOKEN_SECRET = process.env.DATASHADOW_TOKEN_SECRET || 'datashadow-ephemeral-dev-secret-2026';

export interface CapabilityPayload {
  scopes: string[];
  iat: number;
  exp: number;
}

export function issueCapabilityToken(): { token: string; expiresInSeconds: number; scopes: string[] } {
  const now = Math.floor(Date.now() / 1000);
  const expiresInSeconds = 900;
  const scopes = ['cohort:read', 'process:minimized'];
  const payload: CapabilityPayload = {
    scopes,
    iat: now,
    exp: now + expiresInSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(encoded).digest('base64url');
  return { token: `${encoded}.${sig}`, expiresInSeconds, scopes };
}

export function verifyCapabilityToken(authHeader?: string): { valid: boolean; reason?: string } {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { valid: false, reason: 'Missing anonymous capability token' };
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) {
    return { valid: false, reason: 'Malformed capability token' };
  }

  const expectedSig = crypto.createHmac('sha256', TOKEN_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return { valid: false, reason: 'Invalid capability token signature' };
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as CapabilityPayload;
    const now = Math.floor(Date.now() / 1000);
    if (parsed.exp < now) {
      return { valid: false, reason: 'Capability token expired' };
    }
    if (!parsed.scopes.includes('process:minimized')) {
      return { valid: false, reason: 'Insufficient capability scope' };
    }
    return { valid: true };
  } catch {
    return { valid: false, reason: 'Corrupt capability token payload' };
  }
}

const ALLOWED_KEYS = new Set(['ageBand', 'incomeBand', 'cityTier', 'dtiBucket', 'tenureBand']);
const ALLOWED_AGE_BANDS = new Set(['18-24', '25-34', '35-44', '45-54', '55+', '18-34', '45+']);
const ALLOWED_INCOME_BANDS = new Set(['<40k', '40k-80k', '80k-150k', '150k-250k', '250k+', '150k+']);
const ALLOWED_CITY_TIERS = new Set(['Tier-1', 'Tier-2', 'Tier-3']);
const ALLOWED_DTI_BUCKETS = new Set(['0-20%', '20-35%', '35-50%', '50%+']);
const ALLOWED_TENURE_BANDS = new Set(['12-24m', '25-60m', '60m+']);

const PII_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'EMAIL', regex: /[^\s@]+@[^\s@]+\.[^\s@]+/ },
  { label: 'PAN', regex: /\b[A-Z]{5}[0-9]{4}[A-Z]\b/i },
  { label: 'PHONE_OR_ID', regex: /\b\d{10,19}\b/ },
];

export interface GateValidationResult {
  ok: boolean;
  violations: string[];
}

/**
 * Zero-Trust Server Gate:
 * 1. Enforces strict allowlist of generalized fields only (no extra keys).
 * 2. Scans all values for raw PII patterns (email, PAN, 10-19 digit numbers).
 */
export function validateMinimizedPayload(body: unknown): GateValidationResult {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, violations: ['Payload must be a JSON object'] };
  }

  const record = body as Record<string, unknown>;
  const violations: string[] = [];

  for (const key of Object.keys(record)) {
    if (!ALLOWED_KEYS.has(key)) {
      violations.push(`Disallowed field "${key}" rejected by strict schema allowlist`);
    }
  }

  for (const reqKey of ALLOWED_KEYS) {
    if (typeof record[reqKey] !== 'string') {
      violations.push(`Missing or non-string required field "${reqKey}"`);
    }
  }

  if (typeof record.ageBand === 'string' && !ALLOWED_AGE_BANDS.has(record.ageBand)) {
    violations.push('Invalid ageBand value');
  }
  if (typeof record.incomeBand === 'string' && !ALLOWED_INCOME_BANDS.has(record.incomeBand)) {
    violations.push('Invalid incomeBand value');
  }
  if (typeof record.cityTier === 'string' && !ALLOWED_CITY_TIERS.has(record.cityTier)) {
    violations.push('Invalid cityTier value');
  }
  if (typeof record.dtiBucket === 'string' && !ALLOWED_DTI_BUCKETS.has(record.dtiBucket)) {
    violations.push('Invalid dtiBucket value');
  }
  if (typeof record.tenureBand === 'string' && !ALLOWED_TENURE_BANDS.has(record.tenureBand)) {
    violations.push('Invalid tenureBand value');
  }

  const serialized = JSON.stringify(record);
  for (const pattern of PII_PATTERNS) {
    if (pattern.regex.test(serialized)) {
      violations.push(`Potential raw PII pattern (${pattern.label}) detected`);
    }
  }

  return { ok: violations.length === 0, violations };
}

/** Computes generalized cohort benchmarks without storing or seeing any user identity. */
export function scoreCohort(input: {
  ageBand: string;
  incomeBand: string;
  cityTier: string;
  dtiBucket: string;
  tenureBand: string;
}) {
  const tierFactor = input.cityTier === 'Tier-1' ? 1.15 : input.cityTier === 'Tier-2' ? 1.0 : 0.88;
  const incomeBaseMap: Record<string, number> = {
    '<40k': 450000,
    '40k-80k': 950000,
    '80k-150k': 1750000,
    '150k-250k': 2800000,
    '150k+': 3200000,
    '250k+': 4200000,
  };
  const dtiPenaltyMap: Record<string, number> = {
    '0-20%': 0,
    '20-35%': 0.5,
    '35-50%': 1.4,
    '50%+': 2.6,
  };

  const baseLoan = incomeBaseMap[input.incomeBand] ?? 1200000;
  const dtiPenalty = dtiPenaltyMap[input.dtiBucket] ?? 1.0;

  return {
    cohortId: `${input.cityTier}:${input.incomeBand}:${input.ageBand}`.toLowerCase(),
    cohortSize: input.incomeBand === '150k+' ? 1840 : 5120,
    cohortApprovalRate: Number(Math.max(0.32, 0.89 - dtiPenalty * 0.14).toFixed(2)),
    baseAprMin: Number((8.6 + dtiPenalty * 0.45).toFixed(2)),
    baseAprMax: Number((10.4 + dtiPenalty * 0.65).toFixed(2)),
    maxDtiAllowed: 0.45,
    cohortMedianLoan: Math.round(baseLoan * tierFactor),
    source: 'REMOTE_SERVER' as const,
  };
}

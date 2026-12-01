import crypto from 'node:crypto';
import fs from 'node:fs';

const cohortBenchmarks = JSON.parse(
  fs.readFileSync(new URL('./cohortBenchmarks.json', import.meta.url), 'utf8')
) as typeof import('./cohortBenchmarks.json');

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

/** Computes generalized cohort benchmarks from the read-only cohort dataset without user identity. */
export function scoreCohort(input: {
  ageBand: string;
  incomeBand: string;
  cityTier: string;
  dtiBucket: string;
  tenureBand: string;
}) {
  const tierData =
    cohortBenchmarks.tiers[input.cityTier as keyof typeof cohortBenchmarks.tiers] ??
    cohortBenchmarks.tiers['Tier-2'];
  const incomeData =
    cohortBenchmarks.incomeBands[input.incomeBand as keyof typeof cohortBenchmarks.incomeBands] ??
    cohortBenchmarks.incomeBands['40k-80k'];
  const dtiData =
    cohortBenchmarks.dtiBuckets[input.dtiBucket as keyof typeof cohortBenchmarks.dtiBuckets] ??
    cohortBenchmarks.dtiBuckets['20-35%'];
  const tenureData =
    cohortBenchmarks.tenureAdjustments[
      input.tenureBand as keyof typeof cohortBenchmarks.tenureAdjustments
    ] ?? cohortBenchmarks.tenureAdjustments['25-60m'];

  const cohortApprovalRate = Number(
    Math.max(0.15, Math.min(0.96, dtiData.approvalRate + incomeData.approvalBoost)).toFixed(2)
  );
  const baseAprMin = Number(
    (dtiData.aprMin + tierData.aprAdjustment + tenureData.aprDelta).toFixed(2)
  );
  const baseAprMax = Number(
    (dtiData.aprMax + tierData.aprAdjustment + tenureData.aprDelta).toFixed(2)
  );

  return {
    cohortId: `${input.cityTier}:${input.incomeBand}:${input.ageBand}`.toLowerCase(),
    cohortSize: tierData.baseCohortSize,
    cohortApprovalRate,
    baseAprMin,
    baseAprMax,
    maxDtiAllowed: 0.45,
    cohortMedianLoan: Math.round(incomeData.medianLoan * tierData.loanMultiplier),
    source: 'REMOTE_SERVER' as const,
  };
}

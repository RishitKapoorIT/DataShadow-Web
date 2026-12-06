import crypto from 'node:crypto';
import fs from 'node:fs';

const cohortBenchmarks = JSON.parse(
  fs.readFileSync(new URL('./cohortBenchmarks.json', import.meta.url), 'utf8')
) as typeof import('./cohortBenchmarks.json');

const DEV_FALLBACK_SECRET = 'datashadow-ephemeral-dev-secret-2026';

export const MAX_PAYLOAD_BYTES = 16 * 1024; // 16 KB hard request cap

function getTokenSecret(): string {
  if (process.env.DATASHADOW_TOKEN_SECRET) {
    return process.env.DATASHADOW_TOKEN_SECRET;
  }
  if (process.env.VERCEL_ENV === 'production') {
    throw new Error('DATASHADOW_TOKEN_SECRET must be configured in production');
  }
  return DEV_FALLBACK_SECRET;
}

const ALLOWED_ORIGINS = new Set([
  'https://datashadow-web.vercel.app',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]);

const RATE_LIMIT_MAX = 60;
const RATE_LIMIT_WINDOW_MS = 60_000;
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export interface ApiRequestLike {
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
  body?: unknown;
}

export interface ApiResponseLike {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => { json: (data: unknown) => void };
}

/** Sets defensive security headers, strict CORS origin, and rate-limit headers. */
export function applySecurityAndRateLimit(req: ApiRequestLike, res: ApiResponseLike): boolean {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  res.setHeader('X-Frame-Options', 'DENY');

  const rawOrigin = req.headers?.origin;
  const origin = Array.isArray(rawOrigin) ? rawOrigin[0] : rawOrigin;
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  } else {
    res.setHeader('Access-Control-Allow-Origin', 'https://datashadow-web.vercel.app');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  const fwd = req.headers?.['x-forwarded-for'];
  const clientIp =
    (Array.isArray(fwd) ? fwd[0] : fwd)?.split(',')[0]?.trim() ||
    req.socket?.remoteAddress ||
    'local';

  const now = Date.now();
  const entry = rateBuckets.get(clientIp);
  if (!entry || now > entry.resetAt) {
    const resetAt = now + RATE_LIMIT_WINDOW_MS;
    rateBuckets.set(clientIp, { count: 1, resetAt });
    res.setHeader('X-RateLimit-Limit', String(RATE_LIMIT_MAX));
    res.setHeader('X-RateLimit-Remaining', String(RATE_LIMIT_MAX - 1));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(resetAt / 1000)));
    return true;
  }

  entry.count += 1;
  const remaining = Math.max(0, RATE_LIMIT_MAX - entry.count);
  res.setHeader('X-RateLimit-Limit', String(RATE_LIMIT_MAX));
  res.setHeader('X-RateLimit-Remaining', String(remaining));
  res.setHeader('X-RateLimit-Reset', String(Math.ceil(entry.resetAt / 1000)));

  if (entry.count > RATE_LIMIT_MAX) {
    res.status(429).json({ error: 'Rate limit exceeded. Try again shortly.' });
    return false;
  }
  return true;
}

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
  const sig = crypto.createHmac('sha256', getTokenSecret()).update(encoded).digest('base64url');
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

  const expectedSig = crypto.createHmac('sha256', getTokenSecret()).update(encoded).digest('base64url');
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

export function isWithinPayloadLimit(body: unknown): boolean {
  try {
    const bytes = Buffer.byteLength(JSON.stringify(body ?? {}), 'utf8');
    return bytes <= MAX_PAYLOAD_BYTES;
  } catch {
    return false;
  }
}

function scanPiiViolations(record: Record<string, unknown>, violations: string[]) {
  const serialized = JSON.stringify(record);
  for (const pattern of PII_PATTERNS) {
    if (pattern.regex.test(serialized)) {
      violations.push(`Potential raw PII pattern (${pattern.label}) detected`);
    }
  }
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

  scanPiiViolations(record, violations);

  return { ok: violations.length === 0, violations };
}

const ALLOWED_ECOMMERCE_KEYS = new Set(['categoryAffinity', 'priceTierBand']);
const ALLOWED_CATEGORIES = new Set(['electronics', 'home', 'fitness', 'books']);
const ALLOWED_PRICE_TIERS = new Set(['budget', 'mid', 'premium']);

/** Strict 422 gate for E-Commerce personalization: allows only categoryAffinity + priceTierBand. */
export function validateEcommercePayload(body: unknown): GateValidationResult {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, violations: ['Payload must be a JSON object'] };
  }

  const record = body as Record<string, unknown>;
  const violations: string[] = [];

  for (const key of Object.keys(record)) {
    if (!ALLOWED_ECOMMERCE_KEYS.has(key)) {
      violations.push(`Disallowed field "${key}" rejected by strict e-commerce allowlist`);
    }
  }

  for (const reqKey of ALLOWED_ECOMMERCE_KEYS) {
    if (typeof record[reqKey] !== 'string') {
      violations.push(`Missing or non-string required field "${reqKey}"`);
    }
  }

  if (typeof record.categoryAffinity === 'string' && !ALLOWED_CATEGORIES.has(record.categoryAffinity)) {
    violations.push('Invalid categoryAffinity value');
  }
  if (typeof record.priceTierBand === 'string' && !ALLOWED_PRICE_TIERS.has(record.priceTierBand)) {
    violations.push('Invalid priceTierBand value');
  }

  scanPiiViolations(record, violations);

  return { ok: violations.length === 0, violations };
}

const SYNTHETIC_CATALOG: Array<{
  id: string;
  title: string;
  category: 'electronics' | 'home' | 'fitness' | 'books';
  priceTierBand: 'budget' | 'mid' | 'premium';
  priceInr: number;
  tags: string[];
  rating: number;
}> = [
  {
    id: 'ec-101',
    title: 'Keychron-Style Wireless Mechanical Keyboard',
    category: 'electronics',
    priceTierBand: 'mid',
    priceInr: 6499,
    tags: ['wireless', 'ergonomic', 'usb-c'],
    rating: 4.7,
  },
  {
    id: 'ec-102',
    title: 'USB-C Monitor Light Bar (Auto-Dimming)',
    category: 'electronics',
    priceTierBand: 'mid',
    priceInr: 3299,
    tags: ['usb-c', 'desk'],
    rating: 4.6,
  },
  {
    id: 'ec-103',
    title: 'Studio ANC Over-Ear Headphones',
    category: 'electronics',
    priceTierBand: 'mid',
    priceInr: 11999,
    tags: ['wireless', 'audio'],
    rating: 4.8,
  },
  {
    id: 'ec-104',
    title: 'GaN 65W Multi-Port USB-C Charger',
    category: 'electronics',
    priceTierBand: 'budget',
    priceInr: 2199,
    tags: ['usb-c', 'travel'],
    rating: 4.5,
  },
  {
    id: 'ec-105',
    title: '4K OLED Portable Creator Monitor',
    category: 'electronics',
    priceTierBand: 'premium',
    priceInr: 24999,
    tags: ['usb-c', 'desk'],
    rating: 4.9,
  },
  {
    id: 'fit-201',
    title: 'Compact 12kg Adjustable Dumbbell Pair',
    category: 'fitness',
    priceTierBand: 'mid',
    priceInr: 4199,
    tags: ['compact', 'home-gym'],
    rating: 4.6,
  },
  {
    id: 'fit-202',
    title: 'Non-Slip 8mm TPE Yoga Mat',
    category: 'fitness',
    priceTierBand: 'budget',
    priceInr: 1299,
    tags: ['compact', 'home-gym'],
    rating: 4.5,
  },
  {
    id: 'fit-203',
    title: 'Fabric Resistance Band Trio',
    category: 'fitness',
    priceTierBand: 'budget',
    priceInr: 899,
    tags: ['compact', 'home-gym'],
    rating: 4.4,
  },
  {
    id: 'home-301',
    title: 'Modular Bamboo Desk Organizer',
    category: 'home',
    priceTierBand: 'budget',
    priceInr: 1699,
    tags: ['desk', 'ergonomic'],
    rating: 4.6,
  },
  {
    id: 'book-401',
    title: 'Designing Data-Intensive Privacy Systems',
    category: 'books',
    priceTierBand: 'budget',
    priceInr: 1150,
    tags: ['engineering'],
    rating: 4.8,
  },
];

/** Returns generalized synthetic catalog items without storing or inspecting user history. */
export function getCatalogRecommendations(input: { categoryAffinity: string; priceTierBand: string }) {
  const byCategory = SYNTHETIC_CATALOG.filter((item) => item.category === input.categoryAffinity);
  const items = byCategory.length > 0 ? byCategory : SYNTHETIC_CATALOG.slice(0, 3);
  return {
    bandId: `${input.categoryAffinity}:${input.priceTierBand}`,
    items,
    source: 'REMOTE_SERVER' as const,
  };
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

const ALLOWED_INSURANCE_KEYS = new Set(['riskTierBand', 'ageBand', 'regionTier']);
const ALLOWED_RISK_TIERS = new Set(['low', 'moderate', 'elevated']);
const ALLOWED_INSURANCE_AGES = new Set(['18-29', '30-44', '45-59', '60+']);

/** Strict 422 gate for Insurance quoting: allows only riskTierBand, ageBand, regionTier. */
export function validateInsurancePayload(body: unknown): GateValidationResult {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, violations: ['Payload must be a JSON object'] };
  }

  const record = body as Record<string, unknown>;
  const violations: string[] = [];

  for (const key of Object.keys(record)) {
    if (!ALLOWED_INSURANCE_KEYS.has(key)) {
      violations.push(`Disallowed field "${key}" rejected by strict insurance allowlist`);
    }
  }

  for (const reqKey of ALLOWED_INSURANCE_KEYS) {
    if (typeof record[reqKey] !== 'string') {
      violations.push(`Missing or non-string required field "${reqKey}"`);
    }
  }

  if (typeof record.riskTierBand === 'string' && !ALLOWED_RISK_TIERS.has(record.riskTierBand)) {
    violations.push('Invalid riskTierBand value');
  }
  if (typeof record.ageBand === 'string' && !ALLOWED_INSURANCE_AGES.has(record.ageBand)) {
    violations.push('Invalid ageBand value');
  }
  if (typeof record.regionTier === 'string' && !ALLOWED_CITY_TIERS.has(record.regionTier)) {
    violations.push('Invalid regionTier value');
  }

  scanPiiViolations(record, violations);
  return { ok: violations.length === 0, violations };
}

export function getInsuranceBenchmarks(input: {
  riskTierBand: string;
  ageBand: string;
  regionTier: string;
}) {
  const baseByRisk: Record<string, number> = { low: 780, moderate: 1020, elevated: 1380 };
  const multByAge: Record<string, number> = { '18-29': 0.92, '30-44': 1.0, '45-59': 1.24, '60+': 1.55 };
  const deductibleByTier: Record<string, number> = { 'Tier-1': 10000, 'Tier-2': 7500, 'Tier-3': 5000 };

  return {
    bandId: `${input.riskTierBand}:${input.ageBand}:${input.regionTier}`,
    baseRatePerLakh: baseByRisk[input.riskTierBand] ?? 1020,
    coverageMultiplier: multByAge[input.ageBand] ?? 1.0,
    deductibleInr: deductibleByTier[input.regionTier] ?? 10000,
    source: 'REMOTE_SERVER' as const,
  };
}

const ALLOWED_RECRUITMENT_KEYS = new Set(['eligibilityFlags', 'experienceBand']);
const ALLOWED_ELIGIBILITY_KEYS = new Set(['workAuthorized', 'degreeVerified', 'noticePeriodReady']);
const ALLOWED_EXPERIENCE_BANDS = new Set(['0-2y', '3-5y', '6-10y', '10y+']);

/** Strict 422 gate for HR & Recruitment: allows only eligibilityFlags booleans + experienceBand. */
export function validateRecruitmentPayload(body: unknown): GateValidationResult {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, violations: ['Payload must be a JSON object'] };
  }

  const record = body as Record<string, unknown>;
  const violations: string[] = [];

  for (const key of Object.keys(record)) {
    if (!ALLOWED_RECRUITMENT_KEYS.has(key)) {
      violations.push(`Disallowed field "${key}" rejected by strict recruitment allowlist`);
    }
  }

  if (typeof record.experienceBand !== 'string' || !ALLOWED_EXPERIENCE_BANDS.has(record.experienceBand)) {
    violations.push('Missing or invalid experienceBand value');
  }

  if (!record.eligibilityFlags || typeof record.eligibilityFlags !== 'object' || Array.isArray(record.eligibilityFlags)) {
    violations.push('Missing or invalid eligibilityFlags object');
  } else {
    const flags = record.eligibilityFlags as Record<string, unknown>;
    for (const flagKey of Object.keys(flags)) {
      if (!ALLOWED_ELIGIBILITY_KEYS.has(flagKey)) {
        violations.push(`Disallowed nested flag "${flagKey}" rejected`);
      }
    }
    for (const reqFlag of ALLOWED_ELIGIBILITY_KEYS) {
      if (typeof flags[reqFlag] !== 'boolean') {
        violations.push(`Missing or non-boolean eligibility flag "${reqFlag}"`);
      }
    }
  }

  scanPiiViolations(record, violations);
  return { ok: violations.length === 0, violations };
}

export function getRecruitmentBenchmarks(input: {
  eligibilityFlags: { workAuthorized: boolean; degreeVerified: boolean; noticePeriodReady: boolean };
  experienceBand: string;
}) {
  const bands: Record<string, { min: number; max: number; rate: number }> = {
    '0-2y': { min: 700000, max: 1200000, rate: 0.68 },
    '3-5y': { min: 1600000, max: 2400000, rate: 0.78 },
    '6-10y': { min: 2500000, max: 3800000, rate: 0.82 },
    '10y+': { min: 3600000, max: 5200000, rate: 0.85 },
  };
  const cfg = bands[input.experienceBand] ?? bands['3-5y'];
  const allReady =
    input.eligibilityFlags.workAuthorized &&
    input.eligibilityFlags.degreeVerified &&
    input.eligibilityFlags.noticePeriodReady;

  return {
    bandId: `${input.experienceBand}:${allReady ? 'eligible' : 'review'}`,
    cohortShortlistRate: cfg.rate,
    targetBandMinInr: cfg.min,
    targetBandMaxInr: cfg.max,
    nextStepGuidance: allReady
      ? 'Eligible for technical screen — schedule 45-min architecture round'
      : 'Hold for recruiter eligibility check',
    source: 'REMOTE_SERVER' as const,
  };
}

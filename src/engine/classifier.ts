import type { ApplicantProfile, FieldClassification } from './types';

// Verhoeff multiplication table
const VERHOEFF_D = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];

// Verhoeff permutation table
const VERHOEFF_P = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];

/** Validates payment card numbers using the Luhn checksum algorithm. */
export function isValidLuhn(raw: string): boolean {
  const digits = raw.replace(/[\s-]/g, '');
  if (!/^\d{13,19}$/.test(digits)) return false;

  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let digit = Number(digits[i]);
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

/** Validates 12-digit Aadhaar-like identifiers using the Verhoeff checksum. */
export function isValidVerhoeff(raw: string): boolean {
  const digits = raw.replace(/[\s-]/g, '');
  if (!/^\d{12}$/.test(digits)) return false;

  let c = 0;
  const reversed = digits.split('').reverse().map(Number);
  for (let i = 0; i < reversed.length; i++) {
    c = VERHOEFF_D[c][VERHOEFF_P[i % 8][reversed[i]]];
  }
  return c === 0;
}

export const PAN_REGEX = /[A-Z]{5}[0-9]{4}[A-Z]/;
export const EMAIL_REGEX = /[^\s@]+@[^\s@]+\.[^\s@]+/;
export const PHONE_REGEX = /(?:\+91[\s-]?)?[6-9]\d{9}/;

/** Runs content-aware PII detectors across any string value regardless of field name. */
export function detectSensitiveValue(
  rawValue: string
): { detector: 'LUHN' | 'VERHOEFF' | 'REGEX'; label: string } | null {
  const trimmed = rawValue.trim();
  if (!trimmed) return null;

  if (isValidLuhn(trimmed)) {
    return { detector: 'LUHN', label: 'Payment card checksum (Luhn)' };
  }
  if (isValidVerhoeff(trimmed)) {
    return { detector: 'VERHOEFF', label: '12-digit national ID checksum (Verhoeff)' };
  }
  if (EMAIL_REGEX.test(trimmed)) {
    return { detector: 'REGEX', label: 'Email address pattern' };
  }
  if (PAN_REGEX.test(trimmed.toUpperCase())) {
    return { detector: 'REGEX', label: 'PAN tax ID pattern' };
  }
  if (PHONE_REGEX.test(trimmed)) {
    return { detector: 'REGEX', label: 'Phone number pattern' };
  }
  return null;
}

/** Classifies every field using both content-aware value detectors and schema rules. */
export function classifyProfile(profile: ApplicantProfile): FieldClassification[] {
  const baseRules: Array<Omit<FieldClassification, 'detectedSensitivePattern'>> = [
    {
      field: 'fullName',
      category: 'IDENTITY',
      sensitivity: 'HIGH',
      detector: 'SCHEMA_RULE',
      reason: 'Direct personal identifier — must never leave browser',
    },
    {
      field: 'email',
      category: 'IDENTITY',
      sensitivity: 'HIGH',
      detector: 'REGEX',
      reason: 'Contact PII — must never leave browser',
    },
    {
      field: 'phone',
      category: 'IDENTITY',
      sensitivity: 'HIGH',
      detector: 'REGEX',
      reason: 'Contact PII — must never leave browser',
    },
    {
      field: 'pan',
      category: 'FINANCIAL_ID',
      sensitivity: 'HIGH',
      detector: 'REGEX',
      reason: 'Tax identifier (PAN format) — strictly local',
    },
    {
      field: 'aadhaarId',
      category: 'FINANCIAL_ID',
      sensitivity: 'HIGH',
      detector: 'VERHOEFF',
      reason: '12-digit national ID field — strictly local',
    },
    {
      field: 'cardNumber',
      category: 'FINANCIAL_ID',
      sensitivity: 'HIGH',
      detector: 'LUHN',
      reason: 'Payment instrument field — strictly local',
    },
    {
      field: 'monthlyIncome',
      category: 'FINANCIAL_EXACT',
      sensitivity: 'HIGH',
      detector: 'SCHEMA_RULE',
      reason: 'Exact income stays local; generalized into an income band',
    },
    {
      field: 'existingEmi',
      category: 'FINANCIAL_EXACT',
      sensitivity: 'HIGH',
      detector: 'SCHEMA_RULE',
      reason: 'Exact obligations stay local; used for local DTI math',
    },
    {
      field: 'requestedLoan',
      category: 'FINANCIAL_EXACT',
      sensitivity: 'MEDIUM',
      detector: 'SCHEMA_RULE',
      reason: 'Exact requested amount kept local; used during reconstruction',
    },
    {
      field: 'age',
      category: 'DEMOGRAPHIC',
      sensitivity: 'MEDIUM',
      detector: 'SCHEMA_RULE',
      reason: 'Exact age generalized into ageBand before transmission',
    },
    {
      field: 'cityTier',
      category: 'DEMOGRAPHIC',
      sensitivity: 'LOW',
      detector: 'SCHEMA_RULE',
      reason: 'Coarse city tier safe for cohort benchmarking',
    },
    {
      field: 'tenureMonths',
      category: 'DEMOGRAPHIC',
      sensitivity: 'LOW',
      detector: 'SCHEMA_RULE',
      reason: 'Generalized into tenureBand for cohort APR lookup',
    },
  ];

  return baseRules.map((rule) => {
    const raw = profile[rule.field];
    const valueHit = typeof raw === 'string' ? detectSensitiveValue(raw) : null;

    if (valueHit) {
      return {
        ...rule,
        sensitivity: 'HIGH',
        detector: valueHit.detector,
        detectedSensitivePattern: true,
        reason: `${valueHit.label} detected in value — locked locally`,
      };
    }

    return {
      ...rule,
      detectedSensitivePattern: rule.sensitivity === 'HIGH',
    };
  });
}

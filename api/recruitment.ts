import {
  applySecurityAndRateLimit,
  getRecruitmentBenchmarks,
  isWithinPayloadLimit,
  validateRecruitmentPayload,
  verifyCapabilityToken,
  type ApiRequestLike,
  type ApiResponseLike,
} from './_lib.js';

export default function handler(req: ApiRequestLike, res: ApiResponseLike) {
  if (!applySecurityAndRateLimit(req, res)) return;
  if (req.method === 'OPTIONS') {
    res.status(200).json({ ok: true });
    return;
  }
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const rawAuth = req.headers?.authorization;
  const authHeader = Array.isArray(rawAuth) ? rawAuth[0] : rawAuth;
  const auth = verifyCapabilityToken(authHeader);
  if (!auth.valid) {
    res.status(401).json({ error: auth.reason });
    return;
  }

  if (!isWithinPayloadLimit(req.body)) {
    res.status(413).json({ error: 'Payload exceeds 16KB limit' });
    return;
  }

  const gate = validateRecruitmentPayload(req.body);
  if (!gate.ok) {
    console.warn(`[RECRUITMENT GATE 422] Rejected payload with ${gate.violations.length} violation(s)`);
    res.status(422).json({
      error: 'Zero-Trust Server Gate rejected raw resume/compensation/ID/PII payload',
      violations: gate.violations,
    });
    return;
  }

  const body = req.body as {
    eligibilityFlags: { workAuthorized: boolean; degreeVerified: boolean; noticePeriodReady: boolean };
    experienceBand: string;
  };
  const byteSize = Buffer.byteLength(JSON.stringify(body), 'utf8');
  console.info(`[RECRUITMENT 200] Fields: 2 | Size: ${byteSize}B | Sensitive fields: 0`);

  res.status(200).json(getRecruitmentBenchmarks(body));
}

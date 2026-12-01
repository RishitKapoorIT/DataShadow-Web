import { scoreCohort, validateMinimizedPayload, verifyCapabilityToken } from './_lib.js';

export default function handler(
  req: { method?: string; headers?: Record<string, string | undefined>; body?: unknown },
  res: { status: (code: number) => { json: (data: unknown) => void } }
) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const auth = verifyCapabilityToken(req.headers?.authorization);
  if (!auth.valid) {
    res.status(401).json({ error: auth.reason });
    return;
  }

  const gate = validateMinimizedPayload(req.body);
  if (!gate.ok) {
    // Sanitized log: never print raw body values
    console.warn(`[GATE 422] Rejected payload with ${gate.violations.length} violation(s)`);
    res.status(422).json({
      error: 'Zero-Trust Server Gate rejected raw or disallowed payload',
      violations: gate.violations,
    });
    return;
  }

  const body = req.body as {
    ageBand: string;
    incomeBand: string;
    cityTier: string;
    dtiBucket: string;
    tenureBand: string;
  };
  const byteSize = Buffer.byteLength(JSON.stringify(body), 'utf8');
  console.info(`[PROCESS 200] Fields: 5 | Size: ${byteSize}B | Sensitive fields: 0`);

  const cohort = scoreCohort(body);
  res.status(200).json(cohort);
}

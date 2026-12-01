import { applySecurityAndRateLimit, type ApiRequestLike, type ApiResponseLike } from './_lib.js';

export default function handler(req: ApiRequestLike, res: ApiResponseLike) {
  if (!applySecurityAndRateLimit(req, res)) return;
  if (req.method === 'OPTIONS') {
    res.status(200).json({ ok: true });
    return;
  }
  res.status(200).json({
    status: 'ok',
    service: 'DataShadow Zero-Trust Cohort API',
    timestamp: new Date().toISOString(),
  });
}

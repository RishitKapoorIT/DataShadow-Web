import {
  applySecurityAndRateLimit,
  issueCapabilityToken,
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
  const session = issueCapabilityToken();
  res.status(200).json(session);
}

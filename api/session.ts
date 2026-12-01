import { issueCapabilityToken } from './_lib.js';

export default function handler(
  req: { method?: string },
  res: { status: (code: number) => { json: (data: unknown) => void } }
) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const session = issueCapabilityToken();
  res.status(200).json(session);
}

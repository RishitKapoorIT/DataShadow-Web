/**
 * Verifies the live Zero-Trust Server Gate against local dev or production:
 *   BASE_URL=https://datashadow-web.vercel.app node scripts/verify-gate.mjs

 
 */

const baseUrl = (process.env.BASE_URL || 'http://localhost:5173').replace(/\/$/, '');

async function assertStatus(label, actual, expected) {
  if (actual !== expected) {
    throw new Error(`${label}: expected HTTP ${expected}, got ${actual}`);
  }
  console.log(`PASS ${label} -> HTTP ${actual}`);
}

async function main() {
  console.log(`Verifying DataShadow Gate at ${baseUrl}`);

  const health = await fetch(`${baseUrl}/api/health`);
  await assertStatus('GET /api/health', health.status, 200);

  const sessionRes = await fetch(`${baseUrl}/api/session`, { method: 'POST' });
  await assertStatus('POST /api/session', sessionRes.status, 200);
  const { token } = await sessionRes.json();
  if (!token) throw new Error('Missing capability token from /api/session');

  const unauthRes = await fetch(`${baseUrl}/api/process`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer invalid.token' },
    body: JSON.stringify({}),
  });
  await assertStatus('POST /api/process (invalid token)', unauthRes.status, 401);

  const piiRes = await fetch(`${baseUrl}/api/process`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      ageBand: '25-34',
      incomeBand: '80k-150k',
      cityTier: 'Tier-1',
      dtiBucket: '0-20%',
      tenureBand: '25-60m',
      email: 'leak@example.test',
    }),
  });
  await assertStatus('POST /api/process (raw PII blocked)', piiRes.status, 422);

  const oversizeRes = await fetch(`${baseUrl}/api/process`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ blob: 'x'.repeat(17 * 1024) }),
  });
  await assertStatus('POST /api/process (>16KB blocked)', oversizeRes.status, 413);

  const okRes = await fetch(`${baseUrl}/api/process`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      ageBand: '25-34',
      incomeBand: '80k-150k',
      cityTier: 'Tier-1',
      dtiBucket: '0-20%',
      tenureBand: '25-60m',
    }),
  });
  await assertStatus('POST /api/process (minimized payload)', okRes.status, 200);

  const ecomPiiRes = await fetch(`${baseUrl}/api/recommend`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      categoryAffinity: 'electronics',
      priceTierBand: 'mid',
      recentSearches: ['keyboard', 'leak@example.test'],
    }),
  });
  await assertStatus('POST /api/recommend (raw search/PII blocked)', ecomPiiRes.status, 422);

  const ecomOkRes = await fetch(`${baseUrl}/api/recommend`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ categoryAffinity: 'electronics', priceTierBand: 'mid' }),
  });
  await assertStatus('POST /api/recommend (minimized 2 bands)', ecomOkRes.status, 200);

  const insPiiRes = await fetch(`${baseUrl}/api/insurance`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      riskTierBand: 'low',
      ageBand: '30-44',
      regionTier: 'Tier-1',
      nationalId: '999911112221',
    }),
  });
  await assertStatus('POST /api/insurance (raw ID blocked)', insPiiRes.status, 422);

  const insOkRes = await fetch(`${baseUrl}/api/insurance`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ riskTierBand: 'low', ageBand: '30-44', regionTier: 'Tier-1' }),
  });
  await assertStatus('POST /api/insurance (minimized 3 bands)', insOkRes.status, 200);

  const hrPiiRes = await fetch(`${baseUrl}/api/recruitment`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      eligibilityFlags: { workAuthorized: true, degreeVerified: true, noticePeriodReady: true },
      experienceBand: '3-5y',
      currentCompensationInr: 1850000,
    }),
  });
  await assertStatus('POST /api/recruitment (raw salary blocked)', hrPiiRes.status, 422);

  const hrOkRes = await fetch(`${baseUrl}/api/recruitment`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      eligibilityFlags: { workAuthorized: true, degreeVerified: true, noticePeriodReady: true },
      experienceBand: '3-5y',
    }),
  });
  await assertStatus('POST /api/recruitment (minimized flags + band)', hrOkRes.status, 200);

  console.log('All gate checks passed.');
}

main().catch((err) => {
  console.error('Gate verification failed:', err.message);
  process.exit(1);
});

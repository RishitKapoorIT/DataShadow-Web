import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import {
  getCatalogRecommendations,
  getInsuranceBenchmarks,
  getRecruitmentBenchmarks,
  isWithinPayloadLimit,
  issueCapabilityToken,
  scoreCohort,
  validateEcommercePayload,
  validateInsurancePayload,
  validateMinimizedPayload,
  validateRecruitmentPayload,
  verifyCapabilityToken,
} from './api/_lib';

function localZeroTrustApiPlugin(): Plugin {
  return {
    name: 'datashadow-local-api',
    configureServer(server) {
      server.middlewares.use('/api', (req, res, next) => {
        const url = req.url || '';
        const sendJson = (status: number, data: unknown) => {
          res.statusCode = status;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(data));
        };

        if (url === '/health' && req.method === 'GET') {
          sendJson(200, {
            status: 'ok',
            service: 'DataShadow Zero-Trust Cohort API (local dev)',
            timestamp: new Date().toISOString(),
          });
          return;
        }

        if (url === '/session' && req.method === 'POST') {
          sendJson(200, issueCapabilityToken());
          return;
        }

        const handlePostJson = (
          onValidBody: (body: unknown) => void
        ) => {
          let raw = '';
          req.on('data', (chunk) => {
            raw += chunk;
          });
          req.on('end', () => {
            const auth = verifyCapabilityToken(req.headers.authorization);
            if (!auth.valid) {
              sendJson(401, { error: auth.reason });
              return;
            }
            let body: unknown;
            try {
              body = raw ? JSON.parse(raw) : {};
            } catch {
              sendJson(400, { error: 'Invalid JSON body' });
              return;
            }
            if (!isWithinPayloadLimit(body)) {
              sendJson(413, { error: 'Payload exceeds 16KB limit' });
              return;
            }
            onValidBody(body);
          });
        };

        if (url === '/process' && req.method === 'POST') {
          handlePostJson((body) => {
            const gate = validateMinimizedPayload(body);
            if (!gate.ok) {
              sendJson(422, {
                error: 'Zero-Trust Server Gate rejected raw or disallowed payload',
                violations: gate.violations,
              });
              return;
            }
            sendJson(
              200,
              scoreCohort(
                body as {
                  ageBand: string;
                  incomeBand: string;
                  cityTier: string;
                  dtiBucket: string;
                  tenureBand: string;
                }
              )
            );
          });
          return;
        }

        if (url === '/recommend' && req.method === 'POST') {
          handlePostJson((body) => {
            const gate = validateEcommercePayload(body);
            if (!gate.ok) {
              sendJson(422, {
                error: 'Zero-Trust Server Gate rejected raw search/cart/PII payload',
                violations: gate.violations,
              });
              return;
            }
            sendJson(
              200,
              getCatalogRecommendations(
                body as { categoryAffinity: string; priceTierBand: string }
              )
            );
          });
          return;
        }

        if (url === '/insurance' && req.method === 'POST') {
          handlePostJson((body) => {
            const gate = validateInsurancePayload(body);
            if (!gate.ok) {
              sendJson(422, {
                error: 'Zero-Trust Server Gate rejected raw medical/VIN/ID/PII payload',
                violations: gate.violations,
              });
              return;
            }
            sendJson(
              200,
              getInsuranceBenchmarks(
                body as { riskTierBand: string; ageBand: string; regionTier: string }
              )
            );
          });
          return;
        }

        if (url === '/recruitment' && req.method === 'POST') {
          handlePostJson((body) => {
            const gate = validateRecruitmentPayload(body);
            if (!gate.ok) {
              sendJson(422, {
                error: 'Zero-Trust Server Gate rejected raw resume/compensation/ID/PII payload',
                violations: gate.violations,
              });
              return;
            }
            sendJson(
              200,
              getRecruitmentBenchmarks(
                body as {
                  eligibilityFlags: {
                    workAuthorized: boolean;
                    degreeVerified: boolean;
                    noticePeriodReady: boolean;
                  };
                  experienceBand: string;
                }
              )
            );
          });
          return;
        }

        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    localZeroTrustApiPlugin(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'DataShadow — Compute Locally, Share Minimally',
        short_name: 'DataShadow',
        description: 'Zero-Trust Personal Data Architecture',
        theme_color: '#FAF8F4',
        background_color: '#FAF8F4',
        display: 'standalone',
      },
      workbox: {
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
});

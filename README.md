# DataShadow Web (`03SNH-WD-03`)

> **"DataShadow doesn't ask the server to protect your data. It makes sure the server never receives what it doesn't need."**

**Live Demo:** https://datashadow-web.vercel.app  
**Track:** SpectoV National Hackathon (SNH '26) — Web Development (`03SNH-WD-03`)

---

## Problem

Traditional web apps send full personal profiles (names, emails, IDs, exact salaries) to backend servers simply because centralized processing is convenient. DataShadow flips that assumption with a **browser-first zero-trust architecture** demonstrated through synthetic **Loan Pre-Qualification**.

## Architecture

```text
[User Input (Browser)]
        │
        ▼
[Web Worker: Content-Aware PII Classifier (Luhn / Verhoeff / Regex) + Local Math]
        │
        ▼
[Execution Policy Engine] ──(Max Privacy / Offline)──► [IndexedDB Cache + Sync Queue]
        │ (Online & Balanced)                                    │
        ▼                                                        │
[Data Minimizer + Widening Heuristic]                            │
        │  (5 generalized bands only; 0 raw PII)                 │
        ▼                                                        │
[Server Gate: 16KB Cap + Allowlist + PII Scan (422)]             │
        │                                                        │
        ▼                                                        │
[Read-Only Cohort Benchmark Store] ──► (Generalized Benchmarks)  │
        │                                                        │
        └───────────────────────┬────────────────────────────────┘
                                ▼
        [Browser: Local Result Reconstruction (Cohort + Exact Local Data)]
                                │
                                ▼
        [Personalized Offer + Live Byte/Field Metrics + Audit Trail]
```

## Core Capabilities

- **Content-Aware PII Classification (`src/engine/classifier.ts`):** Runs **Luhn** (cards), **Verhoeff** (12-digit IDs), and **Regex** (PAN, email, phone) across *every* string field inside a dedicated **Web Worker**.
- **Computation & Execution Policy Engine (`src/engine/policyEngine.ts`):** Routes each operation (`LOCAL`, `REMOTE`, or `LOCAL_CACHED` + `QUEUED`) by sensitivity, server-cohort dependency, privacy mode, and connectivity.
- **Data Minimization & Widening Heuristic (`src/engine/minimizer.ts`):** Converts exact numbers into broad bands and applies a k-anonymity-inspired widening heuristic for rare outlier combinations.
- **Zero-Trust Server Gate (`api/process.ts`):** Enforces short-lived HMAC **capability-based authorization** (not user auth), a **16KB payload cap (`413`)**, a strict schema allowlist + enum validation, and raw-PII rejection (**`422`**) with metadata-only server logs.
- **Client-Side Result Reconstruction (`src/engine/reconstructor.ts`):** Combines generalized server cohort rates with exact local finances inside the browser.
- **Offline-First & Restricted Connectivity (`src/engine/offlineStore.ts`, `vite-plugin-pwa`):** Service Worker caches the app shell; IndexedDB stores cached cohort baselines, local audit logs, and an auto-syncing offline queue.

## Threat Model & Known Limitations

- **Trusted Client Assumption:** DataShadow prevents unnecessary server exposure and server-side PII leaks; it does not defend against a compromised user device or malicious browser extensions.
- **Pattern & Heuristic Limits:** The server gate rejects *known* raw-PII patterns and disallowed keys, and the widening rule is a rare-combination heuristic rather than a formal mathematical $k$-anonymity proof.
- **Best-Effort Rate Limiting:** In-memory per-IP rate limiting on serverless functions (`60 req/min`) is best-effort per instance.
- **Synthetic Data Only:** All presets and cohort benchmarks are synthetic.

## Local Setup

```bash
npm install
npm test
npm run dev
```

For production on Vercel, configure `DATASHADOW_TOKEN_SECRET` in environment variables.

## Disclosure Log

- **Libraries:** `react`, `react-dom`, `lucide-react`, `idb`, `vite`, `vite-plugin-pwa`, `tailwindcss`, `vitest`, `typescript`
- **Datasets:** Synthetic loan cohort benchmarks (`api/cohortBenchmarks.json`)
- **AI Assistance:** Built with AI-assisted coding and review during SNH '26 (Dec 1–6, 2026)

# DataShadow — Compute Locally, Share Minimally (`03SNH-WD-03`)

[![CI](https://github.com/RishitKapoorIT/DataShadow-Web/actions/workflows/ci.yml/badge.svg)](https://github.com/RishitKapoorIT/DataShadow-Web/actions/workflows/ci.yml)

> **"DataShadow doesn't ask the server to protect your data. It makes sure the server never receives what it doesn't need."**

- **Live Demo:** [https://datashadow-web.vercel.app](https://datashadow-web.vercel.app/)
- **Track:** SpectoV National Hackathon (SNH '26) — Web Development (`03SNH-WD-03`)
- **Positioning:** A browser-first privacy computation layer that helps web applications process sensitive personal and financial fields locally and transmit only the minimum broad ranges their backend needs.

---

## Two Experiences

1. **Live Demo (Default View):** Full working synthetic **Loan Pre-Qualification** reference implementation featuring a 12-field applicant workspace, real-time Web Worker classification, 6-stage **Live Execution Observatory**, **Privacy Ledger & Technical Proof** (Payload Diff, Classifier, Audit JSON/Markdown export, Offline Queue, Capability Token), and a demo-only **Typical site (test 422)** toggle.
2. **Integration Studio:** Shows how companies adopt DataShadow inside existing web apps across **4 working reference workflows**:
   - **Interactive Integration Playground:** Switch between **01 · Acme Finance (Loan)**, **02 · NovaMart (E-Commerce)**, **03 · ShieldSure (Insurance)**, and **04 · TalentVault (HR & Recruitment)**—each wired to real client engines, strict `422` server gates (`/api/process`, `/api/recommend`, `/api/insurance`, `/api/recruitment`), local result reconstruction, and **Balanced / Max Privacy / Offline** modes.
   - **Where DataShadow Fits:** All four industry cards link directly into their working playground demo.
   - **For Developers:** Integration architecture, responsibility split, and a conceptual React contract (*Proposed SDK Interface — current demo runs via `src/engine/`*).

---

## WD-03 Requirement Traceability

| WD-03 Challenge Requirement | Implementation |
| :--- | :--- |
| **1. Identifying sensitive fields** | Content-aware Luhn, Verhoeff & Regex across all string fields in [`src/engine/classifier.ts`](src/engine/classifier.ts), executed inside [`src/engine/worker.ts`](src/engine/worker.ts) |
| **2. Classifying computation** | Operation-level sensitivity & server-dependency rules in [`src/engine/policyEngine.ts`](src/engine/policyEngine.ts) |
| **3. Deciding local vs. remote execution** | Dynamic `LOCAL` / `REMOTE` / `LOCAL_CACHED` / `QUEUED` routing in [`src/engine/policyEngine.ts`](src/engine/policyEngine.ts) & [`src/components/ExecutionObservatory.tsx`](src/components/ExecutionObservatory.tsx) |
| **4. Transforming data before transmission** | Band generalization & rare-combination widening heuristic in [`src/engine/minimizer.ts`](src/engine/minimizer.ts), [`ecommerce.ts`](src/engine/ecommerce.ts), [`insurance.ts`](src/engine/insurance.ts), [`recruitment.ts`](src/engine/recruitment.ts) + strict `422` gates in [`api/process.ts`](api/process.ts), [`recommend.ts`](api/recommend.ts), [`insurance.ts`](api/insurance.ts), [`recruitment.ts`](api/recruitment.ts) |
| **5. Maintaining functionality under restricted connectivity** | `vite-plugin-pwa` Service Worker + IndexedDB cache & auto-sync queue in [`src/engine/offlineStore.ts`](src/engine/offlineStore.ts) |
| **6. Reconstructing server-side results without raw data** | Client-side offer, budget-ranked catalog, insurance quote, and HR role-fit reconstruction in [`src/engine/reconstructor.ts`](src/engine/reconstructor.ts), [`ecommerce.ts`](src/engine/ecommerce.ts), [`insurance.ts`](src/engine/insurance.ts), [`recruitment.ts`](src/engine/recruitment.ts) |

---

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
        │  (5 broad bands only; 0 raw PII)                       │
        ▼                                                        │
[Server Gate: Capability Token (401) + 16KB Cap (413) + Allowlist & PII Scan (422)]
        │                                                        │
        ▼                                                        │
[Read-Only Cohort Benchmark Store] ──► (Generalized Benchmarks)  │
        │                                                        │
        └───────────────────────┬────────────────────────────────┘
                                ▼
        [Browser: Local Result Reconstruction (Cohort + Exact Local Data)]
                                │
                                ▼
        [Personalized Offer + Live Byte/Field Metrics + Zero-PII Audit Receipt]
```

## Core Capabilities

- **Content-Aware PII Classification (`src/engine/classifier.ts`):** Runs **Luhn** (card numbers), **Verhoeff** (12-digit IDs), and **Regex** (PAN, email, phone) across *every* string field inside a dedicated **Web Worker** (`src/engine/worker.ts`).
- **Computation Placement Policy (`src/engine/policyEngine.ts`):** Routes each operation (`LOCAL`, `REMOTE`, or `LOCAL_CACHED` + `QUEUED`) based on sensitivity, server-cohort dependency, privacy mode, and connectivity.
- **Data Minimization & Widening Heuristic (`src/engine/minimizer.ts`):** Converts exact numbers into 5 broad bands (`ageBand`, `incomeBand`, `cityTier`, `dtiBucket`, `tenureBand`) and widens rare outlier combinations to reduce re-identification risk.
- **Stateless Zero-Trust Server Gates (`api/process.ts`, `api/recommend.ts`, `api/insurance.ts`, `api/recruitment.ts`, `api/_lib.ts`):** Enforces short-lived HMAC **capability tokens (`401`)**, a **16KB payload cap (`413`)**, strict schema allowlists + enum/nested-flag validation, and raw-PII rejection (**`422`**) with metadata-only server logs. Raw profiles are never persisted on the server or in `localStorage`/`IndexedDB`.
- **Client-Side Result Reconstruction (`src/engine/reconstructor.ts`):** Combines generalized cohort benchmarks with exact local finances in the browser.
- **Offline-First & Restricted Connectivity (`src/engine/offlineStore.ts`, `vite-plugin-pwa`):** Service Worker caches the app shell; IndexedDB stores cached cohort baselines, local audit logs, and an auto-syncing queue on reconnect.

---

## How to Verify

1. **DevTools Network Proof (Live Demo):** Open DevTools → Network, click **See Demo** (or **Check my eligibility**), and inspect `POST /api/process`. The request body contains only the 5 generalized bands (~100B), zero raw PII.
2. **422 Gate Proof:** Toggle **Typical site (test 422)** in the Live Demo and submit. The server gate rejects the raw synthetic profile with `HTTP 422` and auto-resets the toggle after the run.
3. **Offline & Reconnect Sync:** Switch the header toggle to **Offline** (or DevTools Offline), run a check (served from `LOCAL_CACHED` and queued in IndexedDB), then switch back to **Online** to observe automatic queue sync.
4. **Automated Gate Script (`200`, `401`, `413`, `422` across `/api/process`, `/api/recommend`, `/api/insurance`, `/api/recruitment`):**
   ```bash
   BASE_URL=https://datashadow-web.vercel.app npm run verify:gate
   ```

---

## Threat Model & Known Limitations

- **Trusted Client Assumption:** DataShadow prevents unnecessary server exposure and server-side PII leaks; it does not defend against a compromised user device or malicious browser extensions.
- **Pattern & Heuristic Limits:** The server gate rejects *known* raw-PII patterns and disallowed keys, and the widening rule is a rare-combination heuristic rather than a formal mathematical $k$-anonymity proof. Derived coarse bands (such as `riskTierBand` in Insurance or `eligibilityFlags` in HR) still convey coarse derived signals—while raw medical answers, IDs, VINs, resumes, and salaries never leave the browser.
- **Best-Effort Rate Limiting:** In-memory per-IP rate limiting on serverless functions (`60 req/min`) is best-effort per instance.
- **Synthetic Data Only:** All presets, embedded playground profiles, and cohort benchmarks (`api/cohortBenchmarks.json`) are synthetic.

---

## Local Setup

```bash
npm install
npm test
npm run build
npm run dev
```

For production on Vercel, configure `DATASHADOW_TOKEN_SECRET` in environment variables (the server fails closed in production if unset).

---

## Disclosure Log

- **Libraries:** `react`, `react-dom`, `lucide-react`, `idb`, `vite`, `vite-plugin-pwa`, `@fontsource/instrument-sans`, `@fontsource/newsreader`, `@fontsource/jetbrains-mono`, `tailwindcss`, `vitest`, `typescript`
- **Datasets:** Synthetic loan cohort benchmarks (`api/cohortBenchmarks.json`)
- **AI Assistance:** Built with AI-assisted coding, architecture review, and QA during SNH '26 (Dec 1–6, 2026)

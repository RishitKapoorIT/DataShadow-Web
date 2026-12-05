# DataShadow Web — Zero-Trust Personal Data Architecture (`03 SNH-WD-03`)

> **"DataShadow doesn't ask the server to protect your data. It makes sure the server never receives what it doesn't need."**

## 1. Overview & Domain

* **Hackathon:** SpectoV National Hackathon (SNH '26) — Web Development Track (`03 SNH-WD-03`)
* **Participation:** Individual (Solo Sprint: Dec 1 – Dec 6, 2026)
* **Domain:** **Loan Pre-Qualification (Synthetic Data Only)**
  * **Client holds:** Name, Phone, Email, PAN, Aadhaar-like ID, Bank/Card Number, Exact Monthly Income, Exact Existing EMIs, Requested Loan Amount.
  * **Server holds:** Cohort benchmark dataset + generalized eligibility/APR scoring model.
  * **Zero-Trust Guarantee:** The server **never** receives identity or exact raw financial figures.

---

## 2. End-to-End Architecture

```text
[User Input (Browser)]
        │
        ▼
[Web Worker: PII Classifier (Luhn / Verhoeff / Regex) + Exact Local Math]
        │
        ▼
[Execution Policy Engine] ──(Max Privacy / Offline)──► [IndexedDB Cache + Sync Queue]
        │ (Online & Balanced)                                    │
        ▼                                                        │
[Data Minimizer + K-Anonymity Guardrail]                         │
        │  (Generalized bands only; 0 raw PII)                   │
        ▼                                                        │
[Server Gate: Strict Schema Allowlist + PII Reject (422)]        │
        │                                                        │
        ▼                                                        │
[Server Cohort Scoring Model] ──► (Generalized Cohort Benchmarks)│
        │                                                        │
        └───────────────────────┬────────────────────────────────┘
                                ▼
        [Browser: Local Result Reconstruction (Joins Cohort + Exact Local Data)]
                                │
                                ▼
        [Personalized Offer + Live Byte/Field Metrics + Audit Trail]
```

### Core Architectural Pillars
1. **Sensitive-Data Classification (Web Worker):**
   * Deterministic detectors: **Luhn** checksum (cards), **Verhoeff** checksum (Aadhaar-like IDs), **Regex** (PAN, email, phone, bank/IFSC-like formats), and field-level sensitivity tags (`HIGH` / `MEDIUM` / `LOW`).
2. **Computation Classification & Execution Policy Engine:**
   * Classifies *operations* (not just fields) by `Sensitivity × Server-Data-Needed × Connectivity × Privacy Mode`.

| Operation | Needs Server Cohort? | Sensitivity | Connectivity | Decision |
| :--- | :--- | :--- | :--- | :--- |
| PII Detection & Checksums | No | High | Any | `LOCAL` (Web Worker) |
| Exact DTI & Affordability Math | No | High | Any | `LOCAL` (Web Worker) |
| Generalization / Bucketing | No | Medium | Any | `LOCAL` (Web Worker) |
| Cohort Percentile & Rate Band | **Yes** | Low (Derived) | Online | `REMOTE` (Minimized payload) |
| Cohort Percentile (Fallback) | **Yes** | Low (Derived) | Offline / Slow | `LOCAL_CACHED` + `QUEUED` |
| Personalized Offer Assembly | No | High (re-joins PII) | Any | `LOCAL` (Reconstruction) |

3. **Data Minimization + K-Anonymity Guardrail:**
   * Generalizes exact inputs into bands (`ageBand`, `incomeBand`, `cityTier`, `dtiBucket`).
   * **K-Anonymity Guardrail:** If a combination is too narrow/rare (e.g., `age: 19` + `income > ₹50L`), automatically widens the bucket (`18–25` → `18–35`) and logs `[GUARDRAIL] Bucket widened to prevent re-identification`.
4. **Strict Server Gate (`422 Unprocessable Entity`):**
   * Server independently enforces a strict JSON schema allowlist **and** runs a server-side PII pattern scan. Any raw PII or unexpected field is rejected with `422` and never logged.
   * Server logs record only metadata: `Fields: 4 | Size: 198B | Sensitive fields: 0`.
5. **Client-Side Result Reconstruction:**
   * Server returns generalized cohort data (`cohortApprovalRate`, `baseAprBand`, `maxDtiAllowed`, `cohortMedianLoan`).
   * Browser locally combines cohort benchmarks with the user's exact local values to compute their personalized max loan, exact monthly EMI, and personalized summary—without the server ever knowing who they are.
6. **Offline-First & Restricted Connectivity:**
   * **Service Worker (`vite-plugin-pwa`)** caches the app shell so the app loads offline.
   * **IndexedDB** stores cached cohort baselines, pending remote sync jobs, and audit logs.
   * On reconnect, queued cohort-sync jobs automatically flush and update reconstructed offers.

---

## 3. UI Layout — Single-Screen "Split-Pane" Workspace

Instead of a multi-page CRUD app, use **one primary workspace** (+ a secondary *Architecture & Threat Model* tab) so judges see the entire zero-trust flow at a glance:

* **Left Panel (Input & Controls):**
  * Structured loan pre-qualification form (synthetic data only)
  * **1-Click Synthetic Presets:** *Standard Applicant*, *High-PII + Card Test*, *Rare Profile (K-Anonymity)*
  * **Privacy Mode:** *Balanced (Default)* | *Maximum Privacy (0 bytes leave browser)*
  * **Naive Mode Toggle** *(clearly labeled demo-only)*: compares traditional full-payload transmission vs. DataShadow
  * **Network Toggle:** *Online* | *Simulated Offline*
* **Center Panel (Decisions & Reconstructed Result):**
  * Live **Classification & Policy Decision Table** (Field / Operation, Sensitivity, Decision, Reason, Transform)
  * **Reconstructed Personalized Offer** (with explicit badge showing *Server Cohort Data* vs. *Local Reconstruction*)
* **Right Panel (Zero-Trust Inspector):**
  * **Payload Diff Tab:** Naive Payload vs. DataShadow Minimized Payload + **live computed** byte & field reduction `%`
  * **Audit Trail Tab:** Timestamped log of detections, policy decisions, guardrails, and transmissions
  * **Offline Queue Tab:** Pending/synced operations under restricted connectivity

### Responsive Layout & Device Emulation Rules
* **Desktop (`xl` / `1280px+`):** Clean 3-column split-pane grid (`lg:grid-cols-12` — e.g., `4 / 4 / 4` or `3 / 5 / 4`) with independent scroll areas, generous padding, and zero overlapping text.
* **Tablet (`md`–`lg` / `768px–1279px`):** 2-column layout (Input + Result side-by-side, Inspector full-width below) or clean section tabs so tables never squish.
* **Mobile (`< 768px`):** No crammed multi-column grids. Uses a clean **segmented tab switcher** (*Input* | *Decisions & Result* | *Inspector*) with touch-friendly controls, stacked card-rows for tables, and `overflow-x-auto` safeguards for JSON diffs.
* **Verified across:** Desktop (1440px), Laptop (1280px), Tablet (768px), and Mobile (375px) device emulation.

---

## 4. Tech Stack & Deployment

* **Frontend:** React + TypeScript + Vite + Tailwind CSS + Lucide Icons + `vite-plugin-pwa`
* **Local Compute & Storage:** Web Workers + IndexedDB (`idb`)
* **Backend:** Vercel Serverless Functions (`/api/process`, `/api/health`) — or Express mounted as `/api/*` on a single host to avoid CORS issues and free-tier 50s cold starts
* **Testing:** Vitest / Node test script (`verify.mjs`) covering checksums, policy decisions, and `422` server gate rejection

---

## 5. 6-Day Execution Schedule (Dec 1 – Dec 6, 2026)

| Day | Goal | Status | Key Deliverables | What Is Left |
| :--- | :--- | :--- | :--- | :--- |
| **Dec 1** | **Foundation & Live Skeleton** | ✅ **Done** | Repo (`DataShadow-Web`), engine modules + Vitest tests, `/api/health`, `/api/session`, `/api/process`, live Vercel deployment | — |
| **Dec 2** | **Engine, Checksums & Gate** | ✅ **Done** | Web Worker (`worker.ts`), cross-field Luhn/Verhoeff/PAN/Email/Phone detectors, generalization + widening heuristic, `cohortBenchmarks.json`, strict `422` gate + `16KB` cap (`413`), local result reconstruction, Vercel `DATASHADOW_TOKEN_SECRET` | — |
| **Dec 3** | **Warm Paper UI & Inspector** | ✅ **Done** | Warm Paper editorial UI, `BoundaryHero` + 5-dot pipeline, empty-form **See Demo** flow, reconstructed offer card, Privacy Ledger + collapsible Technical Proof (Payload Diff, Classifier, Audit & JSON/MD Export, Queue, Token & DB) | — |
| **Dec 4** | **Offline-First & Hardening** | ✅ **Built** *(verify)* | `vite-plugin-pwa` Service Worker shell, `idb` IndexedDB cache + auto-sync queue, security headers, strict CORS, rate limiting, sanitized server logs | Manual airplane-mode test on live Vercel URL |
| **Dec 5** | **Testing, Polish & Video** | ⏳ **In Progress** | `README.md`, GitHub Actions CI, `ArchitectureModal`, `DevToolsGuideModal`, `scripts/verify-gate.mjs` (`200/401/413/422` verified live), **7/7** unit tests passing | **Next:** Pipeline `shortLabel` + `"broad ranges"` wording fix, strengthened zero-PII receipt tests, **Integration Studio** (`Live Demo` + `Integration Studio` switcher, embedded host-app playground wired to real engine, 4 industry scenarios, proposed developer integration contract), final QA & 3–5 min demo video |
| **Dec 6** | **Final QA & Submit** | ⬜ **Pending** | — | Final QA (Incognito, mobile, fresh clone), `v1.0.0` GitHub Release + ZIP backup, submit on SNH portal by midday |

### Cut Order (If Behind Schedule)
1. Drop pasted-text input first (keep structured form + presets).
2. Drop secondary Privacy Mode variants (keep *Balanced* + *Offline* + *Naive* comparison).
3. Drop extra polish/charts.
**Never cut:** Strict 422 server gate, client-side result reconstruction, offline mode, or live byte-reduction inspector.

---

## 6. Threat Model & Known Limitations (Include in UI & README)

Judges reward honesty about security boundaries:
* **Trusted Client Assumption:** DataShadow protects against unnecessary server exposure and server breaches, **not** a compromised user device or malicious browser extension.
* **Re-identification Risk:** Even generalized features can narrow down outliers. DataShadow mitigates this with the **K-Anonymity bucket-widening guardrail**, though high-dimensional combinations remain a known trade-off.
* **Synthetic Data Only:** Demo presets and cohort benchmarks use synthetic data for hackathon safety.

---

## 7. Judging Criteria Alignment

* **Technical Implementation (25%):** Web Worker compute, Luhn/Verhoeff detectors, Policy Engine, strict 422 schema+PII gate, local result reconstruction, Service Worker + IndexedDB queue, automated tests.
* **Innovation & Originality (20%):** Round-trip zero-trust architecture (*classify → minimize → cohort score → reconstruct locally*) + live K-anonymity guardrail.
* **Problem Solving & Impact (20%):** Live computed byte/field reduction + 0 raw PII transmitted (provable in Browser DevTools Network tab).
* **UX (15%):** Single-screen split-pane workspace with 1-click presets and clear Naive vs. DataShadow comparison.
* **Scalability & Feasibility (10%):** Pattern generalizes directly to Healthcare triage, HR screening, Insurance quotes, and Tax/Financial calculators.
* **Presentation & Demo (10%):** 3-minute live demo + DevTools Network proof + `curl` 422 rejection + offline/reconnect sync.

---

## 8. Pre-Submission QA & Disclosure Log

### Final QA Checklist
- [ ] GitHub repository is public and accessible
- [ ] `README.md` has problem, architecture diagram, setup steps, and live demo link
- [ ] Live URL works in Incognito + Mobile (no `localhost` references, no cold-start failures)
- [ ] No secrets or `.env` files committed
- [ ] `verify.mjs` / tests pass after final edit
- [ ] 3–5 minute demo video uploaded and link-sharing enabled
- [ ] `git tag v1.0.0` + local ZIP backup created

### AI / Library / Dataset Disclosure Log *(Update from Day 1)*
* **Libraries:** *(list as added, e.g., React, Vite, Tailwind, Lucide, idb, vite-plugin-pwa)*
* **Datasets:** Synthetic loan cohort benchmarks (generated for demo)
* **AI Tools Used:** *(document any AI coding assistance used during Dec 1–6 per SNH '26 rules)*

---

## 9. SNH '26 Web Development Track Checklist Mapping

Covers every item required on the official **Web Development** submission checklist:

| Checklist Item | DataShadow Implementation |
| :--- | :--- |
| **Frontend technologies/frameworks** | React 18+, TypeScript, Vite, Tailwind CSS |
| **Backend technologies/frameworks** | Node.js serverless API routes (`/api/session`, `/api/process`, `/api/health`) — or Express |
| **Database** | **Zero-Trust Split:** Client-side **IndexedDB** (local state, cached cohort baselines, offline sync queue, audit logs) + Server-side read-only **Cohort Benchmark Store** (zero PII tables) |
| **APIs / third-party integrations** | REST JSON API (`/api/session`, `/api/process`, `/api/health`) + Browser Web Crypto / Web Worker / Service Worker APIs |
| **Authentication & authorization** | **Anonymous Capability Token** (`/api/session` issues a short-lived HMAC-signed token with scoped permissions `cohort:read`, `process:minimized` — no user login/PII required) + Policy-based operation authorization |
| **Hosting / deployment** | Vercel (single-host frontend + `/api/*` serverless functions — zero CORS issues, no free-tier cold-start sleep) |
| **Architecture** | Browser-first Zero-Trust Split (*Classify → Policy Decision → Minimize + K-Anonymity → 422 Server Gate → Cohort Score → Local Reconstruction*) |
| **Performance considerations** | Web Worker offloads PII scanning & math off the main thread; payload minimization cuts wire bytes; `vite-plugin-pwa` Service Worker caches app shell; `16KB` request cap + rate limiting |
| **Key libraries/frameworks** | `react`, `vite`, `tailwindcss`, `lucide-react`, `idb`, `vite-plugin-pwa`, `vitest` |

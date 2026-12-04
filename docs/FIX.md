# DataShadow Web — Pre-Submission Fix & Polish Plan (`FIX.md`)

Verified against the current codebase (`src/App.tsx`, `src/components/BoundaryHero.tsx`, `src/components/ExecutionObservatory.tsx`, `src/components/InspectorPanel.tsx`, `src/engine/presets.ts`, `index.html`, `vite.config.ts`).

---

## Already Completed (No Action Needed)
- **Server `DATASHADOW_TOKEN_SECRET`:** Configured in Vercel production.
- **Demo Preset Values:** `DEMO_PRESETS[0]` already uses realistic mid-profile values (`age: 29`, `monthlyIncome: 95000`, `requestedLoan: 1200000`, `tenureMonths: 48`).
- **WD-03 Requirement Table & CI Badge:** Already in `README.md`.
- **Gate & Token Unit Tests:** Expired token, `16KB` (`413`) cap, missing fields, `422` gate, and zero-PII receipt tests already pass (`7/7` in `src/engine/__tests__/engine.test.ts`).

---

## P0 — Must Fix Before Demo Video & Submission

1. **Product Branding, Logo & Single-Line Hero (`index.html`, `vite.config.ts`, `public/favicon.svg`, `BoundaryHero.tsx`, `App.tsx`)**
   - Update `<title>` and PWA manifest name/description to **`DataShadow — Compute Locally, Share Minimally`** (keeping *"Your browser decides what the server gets to know."* as the in-app tagline).
   - Add a custom SVG brand mark (`public/favicon.svg`) in Forest `#1F6F54` + Clay `#B54720` and use it in both the browser tab favicon and the header.
   - Widen the hero text container (`max-w-2xl` → `max-w-4xl`) in `BoundaryHero.tsx` so `"Your personal details and exact income stay in your browser. Only anonymous ranges reach the server."` stays on one line on desktop.

2. **Consistent 6-Stage Execution State Model (`BoundaryHero.tsx`, `ExecutionObservatory.tsx`, `App.tsx`)**
   - Remove hardcoded `'done'` states in `BoundaryHero.tsx` when `runCount === 0`.
   - Align `BoundaryHero.tsx` and `ExecutionObservatory.tsx` to the exact same **6 stages** (`01 SCAN` → `02 POLICY` → `03 MINIMIZE` → `04 422 GATE` → `05 COHORT` → `06 RECONSTRUCT`), all starting in `READY` and updating strictly from actual execution outcomes (`LOCAL`, `REMOTE`, `LOCAL_CACHED`, `QUEUED`, `BLOCKED`, `SKIPPED`).

3. **Auto-Retry on `401` Expired Capability Token (`App.tsx`)**
   - Add a shared `postProcess(body, retry = true)` helper used by both `runFlow()` and `flushOfflineQueue()` that refreshes the in-memory capability token once on `HTTP 401` and checks `sessionRes.ok` in `ensureMemoryToken()`.

4. **Accurate Privacy Ledger & Technical Proof Labels (`InspectorPanel.tsx`, `App.tsx`)**
   - Before transmission (`runCount === 0`), label payloads as **Prepared (not sent yet)** rather than **Sent to /api/process**.
   - Track actual last HTTP status (`200`, `422`, `413`, `401`, or `LOCAL`) and display endpoint + HTTP status in Technical Proof.
   - In Naive Mode (`422`), accurately show **`Raw PII attempted` vs. `Raw PII accepted by server: 0`** instead of claiming `0 raw PII sent`, add a clear **"Synthetic data only"** warning, and auto-reset `naiveMode` after the demo run so the app doesn't stay stuck in it.
   - Mask raw identity fields (`email`, `phone`, `pan`, `aadhaarId`, `cardNumber`) in the Technical Proof JSON viewer by default with a **Reveal synthetic values** toggle.

---

## P1 — UX, Validation & Accessibility

5. **Smooth Numeric Inputs & Bounds (`App.tsx`)**
   - Prevent `age` (`|| 18`) and `tenureMonths` (`|| 12`) from snapping back while the user clears an input; keep string input state or allow empty editing and clamp/validate cleanly (`min`/`max`, non-negative).
   - Add a visible **"Synthetic demo data — no real identity"** note above the form.

6. **Accessibility & Keyboard Support (`App.tsx`, `ArchitectureModal.tsx`, `DevToolsGuideModal.tsx`)**
   - Close both modals on `Escape` key press.
   - Add `role="status"` / `aria-live="polite"` on the gate status line and reconstructed offer summary.
   - Keep the right column (`md:sticky md:top-20`) balanced on desktop and verify `375px` / `768px` / `1280px`+ layouts.

---

## P2 — Final QA (Dec 5–6)

7. **End-to-End Verification**
   - Add unit test coverage for `401` retry behavior / `postProcess` helper if extracted.
   - Run `npm test`, `npm run build`, and `BASE_URL=https://datashadow-web.vercel.app npm run verify:gate`.
   - Manual check in Incognito + mobile (`375px`): Balanced, Max Privacy, Offline + Reconnect auto-sync, and Naive Mode (`422`).
   - Record 3–5 min demo video, tag `v1.0.0`, and submit by midday Dec 6.

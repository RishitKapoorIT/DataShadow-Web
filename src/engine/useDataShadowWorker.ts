import { useEffect, useRef, useState } from 'react';
import { classifyProfile } from './classifier';
import { computeMinimizationMetrics, minimizeProfile } from './minimizer';
import { evaluateExecutionPolicies } from './policyEngine';
import type {
  ApplicantProfile,
  FieldClassification,
  MinimizationMetrics,
  MinimizedPayload,
  NetworkState,
  PolicyDecision,
  PrivacyMode,
} from './types';
import type { WorkerAnalyzeResponse } from './worker';

export interface LocalAnalysisState {
  classifications: FieldClassification[];
  policies: PolicyDecision[];
  minimizedPayload: MinimizedPayload;
  exactDti: number;
  metrics: MinimizationMetrics;
  workerDurationMs: number;
  usedWebWorker: boolean;
}

function computeSynchronously(
  profile: ApplicantProfile,
  privacyMode: PrivacyMode,
  networkState: NetworkState
): LocalAnalysisState {
  const start = performance.now();
  const classifications = classifyProfile(profile);
  const policies = evaluateExecutionPolicies(privacyMode, networkState);
  const { payload: minimizedPayload, exactDti } = minimizeProfile(profile);
  const willTransmitRemote = privacyMode === 'balanced' && networkState === 'online';
  const metrics = computeMinimizationMetrics(
    profile,
    minimizedPayload,
    classifications,
    willTransmitRemote
  );

  return {
    classifications,
    policies,
    minimizedPayload,
    exactDti,
    metrics,
    workerDurationMs: Number((performance.now() - start).toFixed(2)),
    usedWebWorker: false,
  };
}

/**
 * Offloads PII classification, policy evaluation, and generalization to a Web Worker
 * with a synchronous fallback when Web Workers are unavailable.
 */
export function useDataShadowWorker(
  profile: ApplicantProfile,
  privacyMode: PrivacyMode,
  networkState: NetworkState
): LocalAnalysisState {
  const [state, setState] = useState<LocalAnalysisState>(() =>
    computeSynchronously(profile, privacyMode, networkState)
  );
  const workerRef = useRef<Worker | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    if (typeof Worker === 'undefined') return;

    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    workerRef.current = worker;

    worker.onmessage = (event: MessageEvent<WorkerAnalyzeResponse>) => {
      const data = event.data;
      if (data.id !== requestIdRef.current) return;
      setState({
        classifications: data.classifications,
        policies: data.policies,
        minimizedPayload: data.minimizedPayload,
        exactDti: data.exactDti,
        metrics: data.metrics,
        workerDurationMs: data.workerDurationMs,
        usedWebWorker: true,
      });
    };

    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const nextId = ++requestIdRef.current;
    if (workerRef.current) {
      workerRef.current.postMessage({ id: nextId, profile, privacyMode, networkState });
    } else {
      setState(computeSynchronously(profile, privacyMode, networkState));
    }
  }, [profile, privacyMode, networkState]);

  return state;
}

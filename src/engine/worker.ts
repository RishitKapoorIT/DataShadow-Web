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

export interface WorkerAnalyzeRequest {
  id: number;
  profile: ApplicantProfile;
  privacyMode: PrivacyMode;
  networkState: NetworkState;
}

export interface WorkerAnalyzeResponse {
  id: number;
  classifications: FieldClassification[];
  policies: PolicyDecision[];
  minimizedPayload: MinimizedPayload;
  exactDti: number;
  metrics: MinimizationMetrics;
  workerDurationMs: number;
}

self.onmessage = (event: MessageEvent<WorkerAnalyzeRequest>) => {
  const start = performance.now();
  const { id, profile, privacyMode, networkState } = event.data;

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

  const response: WorkerAnalyzeResponse = {
    id,
    classifications,
    policies,
    minimizedPayload,
    exactDti,
    metrics,
    workerDurationMs: Number((performance.now() - start).toFixed(2)),
  };

  self.postMessage(response);
};

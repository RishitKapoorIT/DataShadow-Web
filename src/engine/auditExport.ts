import type {
  AuditEntry,
  MinimizationMetrics,
  MinimizedPayload,
  PolicyDecision,
} from './types';

export interface PrivacyAuditReceipt {
  generatedAt: string;
  architecture: 'DataShadow Web (03SNH-WD-03)';
  metrics: MinimizationMetrics;
  minimizedPayload: MinimizedPayload;
  policyDecisions: Array<{
    operation: string;
    execution: string;
    sensitivity: string;
  }>;
  auditTrail: AuditEntry[];
  rawPiiIncluded: false;
}

/** Builds a sanitized, zero-PII proof-of-minimization receipt for export. */
export function buildPrivacyReceipt(
  metrics: MinimizationMetrics,
  minimizedPayload: MinimizedPayload,
  policies: PolicyDecision[],
  auditTrail: AuditEntry[]
): PrivacyAuditReceipt {
  return {
    generatedAt: new Date().toISOString(),
    architecture: 'DataShadow Web (03SNH-WD-03)',
    metrics,
    minimizedPayload,
    policyDecisions: policies.map((p) => ({
      operation: p.operation,
      execution: p.execution,
      sensitivity: p.sensitivity,
    })),
    auditTrail,
    rawPiiIncluded: false,
  };
}

export function formatReceiptMarkdown(receipt: PrivacyAuditReceipt): string {
  const lines = [
    `# DataShadow Privacy Audit Receipt`,
    `- **Generated:** ${receipt.generatedAt}`,
    `- **Raw PII Included:** ${receipt.rawPiiIncluded}`,
    `- **Byte Reduction:** ${receipt.metrics.byteReductionPct}% (${receipt.metrics.rawBytes}B -> ${receipt.metrics.minimizedBytes}B)`,
    `- **Fields Sent:** ${receipt.metrics.fieldsTransmitted}/${receipt.metrics.totalFields} (${receipt.metrics.sensitiveFieldsBlocked} sensitive blocked)`,
    ``,
    `## Policy Decisions`,
    ...receipt.policyDecisions.map(
      (d) => `- \`${d.operation}\`: **${d.execution}** (${d.sensitivity})`
    ),
    ``,
    `## Audit Trail`,
    ...(receipt.auditTrail.length > 0
      ? receipt.auditTrail.map((a) => `- [${a.timestamp}] **${a.stage}**: ${a.message}`)
      : ['- No runtime events recorded yet']),
  ];
  return lines.join('\n');
}

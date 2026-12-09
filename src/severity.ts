import { ReviewFinding, Severity } from './types.js';

const SEVERITY_BY_KEY: Record<string, Severity> = {
  critical: 'Critical',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
  informational: 'Informational',
  info: 'Informational',
};

/**
 * Normalise model-supplied severity values. Unknown values map to High on
 * purpose: a malformed or manipulated severity must never bypass a blocking
 * gate.
 */
export function normalizeSeverity(value: unknown): Severity {
  const key = String(value ?? '').trim().toLowerCase();
  return SEVERITY_BY_KEY[key] ?? 'High';
}

export function isOpenFinding(finding: ReviewFinding): boolean {
  return finding.resolutionStatus !== 'resolved' && finding.resolutionStatus !== 'false-positive';
}

export function isBlockingFinding(finding: ReviewFinding): boolean {
  if (!isOpenFinding(finding)) return false;
  const severity = normalizeSeverity(finding.severity);
  return severity === 'Critical' || severity === 'High';
}

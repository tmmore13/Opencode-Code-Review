import { ReviewReport } from './types.js';
import { CodeReviewSettings } from './settings.js';

export function evaluateGates(report: ReviewReport, validationPassed: boolean, settings: CodeReviewSettings, validationConfigured = true): { approved: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (settings.qualityGates.requirePassingTests && (!validationPassed || !validationConfigured)) {
    reasons.push(validationConfigured ? 'Tests failed' : 'Required tests could not be detected or run');
  }
  const critical = report.findings.filter(f => f.severity === 'Critical');
  const high = report.findings.filter(f => f.severity === 'High');
  if (settings.qualityGates.blockCriticalFindings && critical.length > 0) {
    reasons.push('Critical findings present');
  }
  if (settings.qualityGates.blockHighSeverityFindings && high.length > 0) {
    reasons.push('High severity findings present');
  }
  return { approved: reasons.length === 0, reasons };
}

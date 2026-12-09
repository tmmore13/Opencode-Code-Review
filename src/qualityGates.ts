import { CodeReviewSettings, defaultSettings } from './settings.js';
import { isOpenFinding, normalizeSeverity } from './severity.js';
import { ReviewReport, ValidationResult } from './types.js';

export interface GateEvaluation {
  approved: boolean;
  reasons: string[];
}

function gateSettings(settings: CodeReviewSettings) {
  // Defensive merge: a partial or corrupt settings object must not disable a gate.
  return { ...defaultSettings.qualityGates, ...(settings.qualityGates ?? {}) };
}

function findResult(
  validation: readonly ValidationResult[],
  tools: readonly string[],
): ValidationResult | undefined {
  return validation.find(result => tools.includes(result.tool));
}

const SECURITY_TOOLS = ['secret-scan', 'security-scan', 'gitleaks', 'trivy'];

/**
 * Evaluate every configured quality gate. A gate that is enabled but whose
 * check was not configured counts as a failure, so a missing build/test/security
 * command cannot silently approve a change.
 *
 * Security is satisfied by the built-in secret scan OR a configured external
 * scanner. If any configured scanner fails, the gate fails even when the secret
 * scan passed.
 */
export function evaluateGates(
  report: ReviewReport,
  validation: readonly ValidationResult[],
  settings: CodeReviewSettings,
): GateEvaluation {
  const reasons: string[] = [];
  const gates = gateSettings(settings);

  const tests = findResult(validation, ['tests', 'pytest']);
  if (gates.requirePassingTests && (!tests || !tests.configured || !tests.passed)) {
    reasons.push(!tests || !tests.configured ? 'Required tests could not be detected or run' : 'Tests failed');
  }

  const build = findResult(validation, ['build']);
  if (gates.requireSuccessfulBuild && (!build || !build.configured || !build.passed)) {
    reasons.push(!build || !build.configured ? 'Required build could not be detected or run' : 'Build failed');
  }

  const security = validation.filter(result => SECURITY_TOOLS.includes(result.tool));
  const configuredSecurity = security.filter(result => result.configured);
  if (gates.requireSecurityScan) {
    if (configuredSecurity.length === 0) {
      reasons.push('Required security scan could not be detected or run');
    } else if (configuredSecurity.some(result => !result.passed)) {
      reasons.push('Security scan failed');
    }
  }

  const open = report.findings.filter(isOpenFinding);
  if (gates.blockCriticalFindings && open.some(f => normalizeSeverity(f.severity) === 'Critical')) {
    reasons.push('Critical findings present');
  }
  if (gates.blockHighSeverityFindings && open.some(f => normalizeSeverity(f.severity) === 'High')) {
    reasons.push('High severity findings present');
  }

  return { approved: reasons.length === 0, reasons };
}

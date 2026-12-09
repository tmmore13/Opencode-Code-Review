import { ReviewFinding } from './types.js';

const secretPatterns: Array<{ category: string; pattern: RegExp }> = [
  { category: 'Private key', pattern: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/g },
  { category: 'AWS access key', pattern: /\bAKIA[0-9A-Z]{16}\b/g },
  { category: 'GitHub token', pattern: /\b(?:gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g },
  { category: 'Slack token', pattern: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g },
  { category: 'Credential assignment', pattern: /\b(?:api[_-]?key|secret|password|access[_-]?token)\b\s*[:=]\s*["'](?!<|your_|example|xxx)[^"'\\\s]{8,}["']/gi },
  { category: 'JWT token', pattern: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g }
];

/** Scans added diff lines and intentionally excludes credential values from output. */
export function scanForSecrets(diff: string): ReviewFinding[] {
  const findings: ReviewFinding[] = [];
  let path = 'unknown';
  const lines = diff.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const header = lines[i].match(/^\+\+\+ b\/(.+)$/);
    if (header) path = header[1];
    if (!lines[i].startsWith('+') || lines[i].startsWith('+++')) continue;
    const source = lines[i].slice(1);
    for (const secret of secretPatterns) {
      secret.pattern.lastIndex = 0;
      if (!secret.pattern.test(source)) continue;
      findings.push({
        severity: 'Critical',
        category: 'Exposed credential',
        filePath: path,
        lineNumber: i + 1,
        problemDescription: `Added code appears to contain a ${secret.category}. The value is intentionally not shown.`,
        supportingEvidence: 'Credential-like value detected on an added diff line.',
        potentialConsequences: 'Unauthorized access to accounts, infrastructure, or user data.',
        recommendedCorrection: 'Remove the value, revoke/rotate it, and load secrets from a secure environment or secret manager.',
        confidenceLevel: 0.95,
        resolutionStatus: 'open'
      });
      break;
    }
  }
  return findings;
}

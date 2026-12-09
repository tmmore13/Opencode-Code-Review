import { ReviewFinding } from './types.js';

export interface SecretPattern {
  category: string;
  pattern: RegExp;
}

export const secretPatterns: ReadonlyArray<SecretPattern> = [
  { category: 'Private key', pattern: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/g },
  { category: 'AWS access key', pattern: /\bAKIA[0-9A-Z]{16}\b/g },
  { category: 'GitHub token', pattern: /\b(?:gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g },
  { category: 'Slack token', pattern: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g },
  { category: 'Credential assignment', pattern: /\b(?:api[_-]?key|secret|password|access[_-]?token)\b\s*[:=]\s*["'](?!<|your_|example|xxx)[^"'\\\s]{8,}["']/gi },
  { category: 'JWT token', pattern: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g },
  { category: 'Generic bearer token', pattern: /\bBearer\s+[A-Za-z0-9._~+/=-]{20,}/g },
];

function matches(source: string): SecretPattern | undefined {
  for (const secret of secretPatterns) {
    const pattern = new RegExp(secret.pattern.source, secret.pattern.flags);
    if (pattern.test(source)) return secret;
  }
  return undefined;
}

/**
 * Replace detected credential values with a marker. Used before a diff is sent
 * to a model so secrets are never transmitted, and when rendering reports.
 */
export function redactSecretValues(text: string): string {
  let output = text;
  for (const secret of secretPatterns) {
    const flags = secret.pattern.flags.includes('g') ? secret.pattern.flags : `${secret.pattern.flags}g`;
    output = output.replace(new RegExp(secret.pattern.source, flags), '[REDACTED]');
  }
  return output;
}

/**
 * Scan added diff lines. The finding never contains the credential value.
 * Line numbers are the line numbers in the new source file (derived from the
 * hunk header), not the index of the line within the diff.
 */
export function scanForSecrets(diff: string): ReviewFinding[] {
  const findings: ReviewFinding[] = [];
  let path = 'unknown';
  let newLine = 0;
  let inHunk = false;
  const lines = diff.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (line.startsWith('diff --git ')) {
      inHunk = false;
      continue;
    }

    // A content line can itself begin with "++ ". Only treat +++ as a file
    // header outside a hunk, where Git actually places it.
    const fileHeader = line.match(/^\+\+\+ (?:b\/)?(.+)$/);
    if (fileHeader && !inHunk) {
      if (fileHeader[1] !== '/dev/null') path = fileHeader[1];
      continue;
    }
    if (
      line.startsWith('--- ') ||
      line.startsWith('index ') ||
      line.startsWith('new file mode ') ||
      line.startsWith('deleted file mode ') ||
      line.startsWith('similarity index ') ||
      line.startsWith('rename from ') ||
      line.startsWith('rename to ') ||
      line.startsWith('Binary files ') ||
      line.startsWith('\\ No newline')
    ) {
      continue;
    }

    const hunk = line.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hunk) {
      newLine = Number(hunk[1]);
      inHunk = true;
      continue;
    }

    if (line.startsWith('+')) {
      const source = line.slice(1);
      const secret = matches(source);
      if (secret) {
        findings.push({
          severity: 'Critical',
          category: 'Exposed credential',
          filePath: path,
          lineNumber: newLine > 0 ? newLine : i + 1,
          problemDescription: `Added code appears to contain a ${secret.category}. The value is intentionally not shown.`,
          supportingEvidence: 'Credential-like value detected on an added diff line.',
          potentialConsequences: 'Unauthorized access to accounts, infrastructure, or user data.',
          recommendedCorrection: 'Remove the value, revoke/rotate it, and load secrets from a secure environment or secret manager.',
          confidenceLevel: 0.95,
          resolutionStatus: 'open',
        });
      }
      if (inHunk) newLine += 1;
    } else if (line.startsWith(' ') && inHunk) {
      newLine += 1;
    }
  }

  return findings;
}

import { ReviewFinding, ReviewReport, ValidationResult } from './types.js';
import { normalizeSeverity } from './severity.js';
import { redactSecretValues } from './secretScanner.js';

const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/** Remove secrets and control characters from text that leaves the process. */
function clean(value: unknown): string {
  const text = typeof value === 'string' ? value : String(value ?? '');
  return redactSecretValues(text).replace(CONTROL_CHARS, '');
}

/** Escape text for safe inline Markdown/HTML rendering. */
function escapeInline(value: unknown): string {
  return clean(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/[\\`*_{}\[\]()#|!]/g, '\\$&')
    .replace(/[\r\n]+/g, ' ');
}

function cleanFinding(finding: ReviewFinding): ReviewFinding {
  return {
    ...finding,
    category: clean(finding.category),
    filePath: clean(finding.filePath),
    problemDescription: clean(finding.problemDescription),
    supportingEvidence: finding.supportingEvidence ? clean(finding.supportingEvidence) : undefined,
    potentialConsequences: finding.potentialConsequences ? clean(finding.potentialConsequences) : undefined,
    recommendedCorrection: clean(finding.recommendedCorrection),
  };
}

function cleanResult(result: ValidationResult): ValidationResult {
  return {
    ...result,
    tool: clean(result.tool),
    output: clean(result.output),
    errors: result.errors?.map(clean),
  };
}

function sanitizeReport(report: ReviewReport): ReviewReport {
  return {
    ...report,
    verdict: report.verdict,
    modelUsed: clean(report.modelUsed),
    commitHash: report.commitHash ? clean(report.commitHash) : undefined,
    findings: report.findings.map(cleanFinding),
    securityFindings: report.securityFindings?.map(cleanFinding),
    testResults: report.testResults?.map(cleanResult),
  };
}

export function toMarkdown(report: ReviewReport): string {
  let md = `# Review Report\n\n`;
  md += `Verdict: **${escapeInline(report.verdict)}**\n\n`;
  md += `Model: ${escapeInline(report.modelUsed)}\n`;
  if (report.commitHash) md += `Commit: ${escapeInline(report.commitHash)}\n`;
  md += `Timestamp: ${escapeInline(report.timestamp)}\n\n`;
  md += `## Findings\n\n`;
  if (report.findings.length === 0) md += `No findings.\n`;
  for (const f of report.findings) {
    md += `### ${escapeInline(normalizeSeverity(f.severity))} - ${escapeInline(f.category)}\n`;
    md += `- File: ${escapeInline(f.filePath)}${f.lineNumber ? `:${f.lineNumber}` : ''}\n`;
    md += `- Problem: ${escapeInline(f.problemDescription)}\n`;
    if (f.supportingEvidence) md += `- Evidence: ${escapeInline(f.supportingEvidence)}\n`;
    if (f.potentialConsequences) md += `- Impact: ${escapeInline(f.potentialConsequences)}\n`;
    md += `- Recommendation: ${escapeInline(f.recommendedCorrection)}\n`;
    md += `- Confidence: ${Math.round(f.confidenceLevel * 100)}%\n\n`;
  }
  if (report.testResults?.length) md += toValidationMarkdown(report.testResults);
  return md;
}

function codeFence(output: string): string {
  return output.replace(/```/g, '`\u200b``');
}

export function toValidationMarkdown(results: readonly ValidationResult[]): string {
  let md = `## Validation\n\n`;
  md += `| Tool | Configured | Result |\n|---|---|---|\n`;
  for (const result of results) {
    const outcome = !result.configured ? 'Not configured' : result.passed ? 'Passed' : 'Failed';
    md += `| ${escapeInline(result.tool)} | ${result.configured ? 'Yes' : 'No'} | ${outcome} |\n`;
  }
  md += `\n`;
  for (const result of results) {
    if (!result.configured || !result.output.trim()) continue;
    md += `### ${escapeInline(result.tool)}\n\n`;
    md += '```text\n';
    md += `${codeFence(clean(result.output).trim()).slice(0, 4_000)}\n`;
    md += '```\n\n';
  }
  return md;
}

export function toJSON(report: ReviewReport): string {
  return JSON.stringify(sanitizeReport(report), null, 2);
}

function ruleId(category: string): string {
  const id = clean(category).replace(/[^A-Za-z0-9_.-]+/g, '_').replace(/^_+|_+$/g, '');
  return id || 'general';
}

function artifactUri(path: string): string {
  const uri = clean(path).replace(/\\/g, '/').replace(/^\.\//, '');
  return uri || 'unknown';
}

function mapSeverity(severity: string): 'error' | 'warning' | 'note' {
  switch (normalizeSeverity(severity)) {
    case 'Critical':
    case 'High':
      return 'error';
    case 'Medium':
      return 'warning';
    default:
      return 'note';
  }
}

export function toSARIF(report: ReviewReport): string {
  const ruleMap = new Map<string, string>();
  for (const finding of report.findings) {
    const id = ruleId(finding.category);
    if (!ruleMap.has(id)) ruleMap.set(id, clean(finding.category) || id);
  }

  const sarif = {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: 'OpenCode Code Review',
            informationUri: 'https://opencode.ai',
            rules: [...ruleMap].map(([id, name]) => ({
              id,
              name,
              shortDescription: { text: name },
            })),
          },
        },
        results: report.findings.map(finding => ({
          ruleId: ruleId(finding.category),
          level: mapSeverity(finding.severity),
          message: { text: clean(finding.problemDescription) },
          locations: [
            {
              physicalLocation: {
                artifactLocation: { uri: artifactUri(finding.filePath) },
                region: { startLine: finding.lineNumber && finding.lineNumber > 0 ? finding.lineNumber : 1 },
              },
            },
          ],
          properties: {
            confidence: finding.confidenceLevel,
            resolution: finding.resolutionStatus,
            severity: normalizeSeverity(finding.severity),
          },
        })),
      },
    ],
  };
  return JSON.stringify(sarif, null, 2);
}

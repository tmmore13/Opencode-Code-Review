import test from 'node:test';
import assert from 'node:assert/strict';
import { toJSON, toMarkdown, toSARIF, toValidationMarkdown } from '../src/reviewReport.js';
import type { ReviewReport } from '../src/types.js';

const secret = 's3cr3t-value-1234567890';

function report(overrides: Partial<ReviewReport> = {}): ReviewReport {
  return {
    verdict: 'CHANGES REQUIRED',
    modelUsed: 'ollama/qwen',
    commitHash: 'abc123',
    timestamp: '2026-01-01T00:00:00.000Z',
    findings: [
      {
        severity: 'High',
        category: 'Security',
        filePath: 'src/a.ts',
        lineNumber: 7,
        problemDescription: 'Value <script>alert(1)</script> and [link](javascript:alert(1))',
        supportingEvidence: `apiKey = "${secret}"`,
        potentialConsequences: 'Exposure',
        recommendedCorrection: 'Remove it',
        confidenceLevel: 0.8,
        resolutionStatus: 'open',
      },
    ],
    securityFindings: [],
    testResults: [
      { passed: false, tool: 'tests', configured: true, output: `failed with apiKey = "${secret}"` },
    ],
    ...overrides,
  };
}

test('markdown escapes HTML and markdown and redacts secrets', () => {
  const markdown = toMarkdown(report());
  assert.doesNotMatch(markdown, /<script>/);
  assert.doesNotMatch(markdown, new RegExp(secret));
  assert.match(markdown, /&lt;script&gt;/);
  assert.match(markdown, /\[REDACTED\]/);
  assert.match(markdown, /## Validation/);
});

test('JSON redacts findings, security findings and validation output', () => {
  const json = toJSON(report());
  assert.doesNotMatch(json, new RegExp(secret));
  const parsed = JSON.parse(json);
  assert.equal(parsed.findings[0].severity, 'High');
  assert.equal(parsed.testResults[0].output.includes('[REDACTED]'), true);
});

test('SARIF has the required shape and maps severities', () => {
  const sarif = JSON.parse(toSARIF(report()));
  assert.equal(sarif.version, '2.1.0');
  assert.equal(sarif.runs.length, 1);
  const run = sarif.runs[0];
  assert.equal(run.tool.driver.name, 'OpenCode Code Review');
  assert.equal(run.results.length, 1);
  assert.equal(run.results[0].level, 'error');
  assert.equal(run.results[0].ruleId, 'Security');
  assert.equal(run.results[0].locations[0].physicalLocation.artifactLocation.uri, 'src/a.ts');
  assert.equal(run.results[0].locations[0].physicalLocation.region.startLine, 7);
  assert.equal(run.tool.driver.rules[0].id, 'Security');
});

test('SARIF clamps invalid line numbers and normalises unknown categories', () => {
  const sarif = JSON.parse(
    toSARIF(
      report({
        findings: [
          {
            severity: 'Medium',
            category: '***',
            filePath: '',
            lineNumber: 0,
            problemDescription: 'x',
            recommendedCorrection: 'y',
            confidenceLevel: 0.1,
            resolutionStatus: 'open',
          },
        ],
      }),
    ),
  );
  const result = sarif.runs[0].results[0];
  assert.equal(result.ruleId, 'general');
  assert.equal(result.locations[0].physicalLocation.region.startLine, 1);
  assert.equal(result.locations[0].physicalLocation.artifactLocation.uri, 'unknown');
});

test('validation markdown marks unconfigured tools instead of claiming a pass', () => {
  const markdown = toValidationMarkdown([
    { passed: true, tool: 'tests', configured: false, output: 'No tests' },
    { passed: false, tool: 'build', configured: true, output: 'boom' },
  ]);
  assert.match(markdown, /Not configured/);
  assert.match(markdown, /Failed/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateGates } from '../src/qualityGates.js';
import { mergeSettings } from '../src/settings.js';
import type { ReviewFinding, ReviewReport, ValidationResult } from '../src/types.js';

function report(findings: ReviewFinding[] = []): ReviewReport {
  return {
    verdict: 'APPROVED',
    findings,
    modelUsed: 'test/model',
    timestamp: new Date().toISOString(),
  };
}

function finding(overrides: Partial<ReviewFinding> = {}): ReviewFinding {
  return {
    severity: 'Critical',
    category: 'Correctness',
    filePath: 'src/a.ts',
    lineNumber: 1,
    problemDescription: 'A defect',
    recommendedCorrection: 'Fix it',
    confidenceLevel: 0.9,
    resolutionStatus: 'open',
    ...overrides,
  };
}

const passing: ValidationResult[] = [
  { passed: true, tool: 'tests', configured: true, output: 'ok' },
  { passed: true, tool: 'build', configured: true, output: 'ok' },
  { passed: true, tool: 'secret-scan', configured: true, output: 'ok' },
];

test('approves when every required check passes and no finding blocks', () => {
  const gate = evaluateGates(report(), passing, mergeSettings({}));
  assert.equal(gate.approved, true);
  assert.deepEqual(gate.reasons, []);
});

test('missing or unconfigured tests block approval', () => {
  const gate = evaluateGates(
    report(),
    [
      { passed: true, tool: 'build', configured: true, output: 'ok' },
      { passed: true, tool: 'secret-scan', configured: true, output: 'ok' },
    ],
    mergeSettings({}),
  );
  assert.equal(gate.approved, false);
  assert.match(gate.reasons.join(' '), /tests/i);
});

test('failing build blocks approval', () => {
  const gate = evaluateGates(
    report(),
    [
      { passed: true, tool: 'tests', configured: true, output: 'ok' },
      { passed: false, tool: 'build', configured: true, output: 'boom' },
      { passed: true, tool: 'secret-scan', configured: true, output: 'ok' },
    ],
    mergeSettings({}),
  );
  assert.equal(gate.approved, false);
  assert.match(gate.reasons.join(' '), /build/i);
});

test('secret-scan failure blocks the security gate', () => {
  const gate = evaluateGates(
    report(),
    [
      { passed: true, tool: 'tests', configured: true, output: 'ok' },
      { passed: true, tool: 'build', configured: true, output: 'ok' },
      { passed: false, tool: 'secret-scan', configured: true, output: 'secret' },
    ],
    mergeSettings({}),
  );
  assert.equal(gate.approved, false);
  assert.match(gate.reasons.join(' '), /security/i);
});

test('a failing external scanner blocks even when the secret scan passes', () => {
  const gate = evaluateGates(
    report(),
    [
      ...passing,
      { passed: false, tool: 'trivy', configured: true, output: 'vulnerability' },
    ],
    mergeSettings({}),
  );
  assert.equal(gate.approved, false);
  assert.match(gate.reasons.join(' '), /security/i);
});

test('critical findings block unless the gate is disabled', () => {
  const blocked = evaluateGates(report([finding()]), passing, mergeSettings({}));
  assert.equal(blocked.approved, false);
  assert.match(blocked.reasons.join(' '), /Critical/i);

  const allowed = evaluateGates(
    report([finding()]),
    passing,
    mergeSettings({ qualityGates: { blockCriticalFindings: false } }),
  );
  assert.equal(allowed.approved, true);
});

test('resolved and false-positive findings do not block', () => {
  const gate = evaluateGates(
    report([
      finding({ resolutionStatus: 'resolved' }),
      finding({ severity: 'High', resolutionStatus: 'false-positive' }),
    ]),
    passing,
    mergeSettings({}),
  );
  assert.equal(gate.approved, true);
});

test('severity matching is case-insensitive and unknown values are treated as high', () => {
  const gate = evaluateGates(
    report([finding({ severity: 'CRITICAL' as never })]),
    passing,
    mergeSettings({}),
  );
  assert.equal(gate.approved, false);

  const unknown = evaluateGates(
    report([finding({ severity: 'urgent' as never })]),
    passing,
    mergeSettings({}),
  );
  assert.equal(unknown.approved, false);
  assert.match(unknown.reasons.join(' '), /High/i);
});

test('disabled gates are not evaluated', () => {
  const gate = evaluateGates(
    report([finding()]),
    [],
    mergeSettings({
      qualityGates: {
        requirePassingTests: false,
        requireSuccessfulBuild: false,
        requireSecurityScan: false,
        blockCriticalFindings: false,
        blockHighSeverityFindings: false,
      },
    }),
  );
  assert.equal(gate.approved, true);
});

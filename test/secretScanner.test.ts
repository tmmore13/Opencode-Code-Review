import test from 'node:test';
import assert from 'node:assert/strict';
import { redactSecretValues, scanForSecrets } from '../src/secretScanner.js';

const secret = 's3cr3t-value-1234567890';

const diff = [
  'diff --git a/src/config.ts b/src/config.ts',
  'index 1111111..2222222 100644',
  '--- a/src/config.ts',
  '+++ b/src/config.ts',
  '@@ -1,2 +1,3 @@',
  ' const untouched = true;',
  `+const apiKey = "${secret}";`,
  ' const after = true;',
].join('\n');

test('finds credentials on added lines and reports the new-file line number', () => {
  const findings = scanForSecrets(diff);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].filePath, 'src/config.ts');
  assert.equal(findings[0].lineNumber, 2);
  assert.equal(findings[0].severity, 'Critical');
  assert.equal(findings[0].resolutionStatus, 'open');
  assert.doesNotMatch(JSON.stringify(findings[0]), new RegExp(secret));
});

test('ignores credentials on context lines and in removed lines', () => {
  const findings = scanForSecrets(
    [
      'diff --git a/a.ts b/a.ts',
      '--- a/a.ts',
      '+++ b/a.ts',
      '@@ -1,2 +1,2 @@',
      `-const apiKey = "${secret}";`,
      ` const apiKey = "${secret}";`,
      '+const safe = 1;',
    ].join('\n'),
  );
  assert.equal(findings.length, 0);
});

test('redacts every detected credential value', () => {
  const output = redactSecretValues(diff);
  assert.doesNotMatch(output, new RegExp(secret));
  assert.match(output, /\[REDACTED\]/);
});

test('does not confuse an added line beginning with ++ for a file header', () => {
  const findings = scanForSecrets(
    [
      'diff --git a/a.ts b/a.ts',
      '--- a/a.ts',
      '+++ b/a.ts',
      '@@ -1,1 +1,2 @@',
      '++ this line starts with plus plus',
      `+const token = "ghp_${'a'.repeat(30)}";`,
    ].join('\n'),
  );
  assert.equal(findings.length, 1);
  assert.equal(findings[0].filePath, 'a.ts');
  assert.equal(findings[0].lineNumber, 2);
});

test('detects private keys, AWS keys, GitHub tokens and bearer tokens', () => {
  const findings = scanForSecrets(
    [
      'diff --git a/secrets.txt b/secrets.txt',
      '--- /dev/null',
      '+++ b/secrets.txt',
      '@@ -0,0 +1,4 @@',
      '+-----BEGIN RSA PRIVATE KEY-----',
      '+AKIAABCDEFGHIJKLMNOP',
      `+token = "ghp_${'b'.repeat(30)}"`,
      `+Authorization: Bearer ${'c'.repeat(30)}`,
    ].join('\n'),
  );
  assert.equal(findings.length, 4);
  for (const finding of findings) {
    assert.equal(finding.filePath, 'secrets.txt');
    assert.doesNotMatch(JSON.stringify(finding), /AKIAABCDEFGHIJKLMNOP/);
  }
});
